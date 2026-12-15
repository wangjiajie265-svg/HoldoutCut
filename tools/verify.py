"""Verify a HoldoutCut JSON certificate without third-party libraries or an optimizer.

The certificate concerns the listed conflict graph. No image files are opened.
"""
import argparse
from collections import deque
import json
from pathlib import Path
import re


def require(condition, text):
    if not condition:
        raise ValueError(text)


def verify(report):
    require(report['version'] == 1, 'unsupported version')
    graph, proof = report['input'], report['proof']
    vertices, edges = graph['samples'], graph['edges']
    n = len(vertices)
    require(0 < n <= 1200 and len(edges) <= 360000, 'size')
    require(proof['feasible'] is True, 'not a feasible cover')
    require(len(proof['dual']) == len(edges), 'packing length')
    names = [v['id'] for v in vertices]
    require(all(isinstance(x, str) and x for x in names) and len(set(names)) == n, 'sample IDs')
    require(len(report['sha256']) == n and all(re.fullmatch('[a-f0-9]{64}', x)
            for x in report['sha256']), 'fingerprint format')
    left, right = set(), set()
    for i, v in enumerate(vertices):
        require(v['split'] in ('train','val'), 'partition')
        require(type(v['cost']) is int and 1 <= v['cost'] <= 10000 and type(v['lock']) is bool, 'cost or lock')
        (left if v['split']=='train' else right).add(i)
    require(len({tuple(e) for e in edges}) == len(edges), 'duplicate edges')
    forward = [[] for _ in range(n)]
    backward = [[] for _ in range(n)]
    used = [0] * n

    def add(a,b):
        forward[a].append(b)
        backward[b].append(a)

    for (a,b), amount in zip(edges, proof['dual']):
        require(type(a) is int and type(b) is int and a in left and b in right, 'edge')
        require(type(amount) is int and amount >= 0, 'negative or nonintegral packing')
        used[a] += amount
        used[b] += amount
        add(a,b)
        if amount:
            add(b,a)
    for i, v in enumerate(vertices):
        require(v['lock'] or used[i] <= v['cost'], 'budget exceeded')
    bound = sum(proof['dual'])
    require(type(proof['cost']) is int and bound == proof['cost'], 'incorrect lower bound')
    for key in ('keepVal','keepTrain'):
        cover = set(proof[key])
        require(len(cover) == len(proof[key]) and all(type(i) is int and 0 <= i < n
                and not vertices[i]['lock'] for i in cover), 'lock or index')
        require(all(a in cover or b in cover for a,b in edges), 'uncovered edge')
        require(sum(vertices[i]['cost'] for i in cover) == bound, 'duality gap')

    def traverse(group, arcs):
        queue = deque(i for i in group if vertices[i]['lock'] or used[i] < vertices[i]['cost'])
        seen = set(queue)
        while queue:
            for j in arcs[queue.popleft()]:
                if j not in seen:
                    seen.add(j)
                    queue.append(j)
        return seen

    source = traverse(left, forward)
    sink = traverse(right, backward)
    require(not source & sink, 'augmenting path')
    required = (source & right) | (sink & left)
    retained = (source & left) | (sink & right)
    expected = ['always' if i in required else 'never' if i in retained else 'optional' for i in range(n)]
    require(proof['status'] == expected, 'wrong all-optima status')
    require(set(proof['keepTrain']) == (left & sink) | (right - sink), 'wrong training priority')
    require(set(proof['keepVal']) == (right & source) | (left - source), 'wrong validation priority')
    key = report['policy']
    require(key in ('keepVal', 'keepTrain'), 'unknown policy')
    chosen = set(proof[key])
    for label, select in [('quarantine',True), ('retain',False)]:
        expected = [name for i,name in enumerate(names) if (i in chosen) == select]
        require(report[label] == expected, 'wrong ' + label + ' list')
    return dict(cost=bound, edges=len(edges), samples=n, quarantine=len(chosen), forced=len(required))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('report', type=Path)
    args = parser.parse_args()
    try:
        result = verify(json.loads(args.report.read_text(encoding='utf8')))
    except (KeyError, TypeError, ValueError, IndexError, OSError) as exc:
        parser.error('invalid report: ' + str(exc))
    print('PASS',json.dumps(result))
