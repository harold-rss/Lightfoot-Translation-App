"""Build data/xrefs/NN.json (verse to verse references, one small file per book) from OpenBible.info's list.

    python3 tools/build_xrefs.py cross_references.txt

Source: https://www.openbible.info/labs/cross-references/ (CC BY; the app shows the credit).
Only verse numbers, no Bible text. Per verse the best 8 by readers' votes, 2 votes or more, best first.
Each file: {"1:1": "43.1.1-3 58.11.3"} = book number, chapter, verse (to verse, or to chapter.verse).
"""
import collections, json, pathlib, sys

BOOKS = ('Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song Isa Jer '
         'Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal Matt Mark Luke John Acts Rom 1Cor 2Cor Gal Eph '
         'Phil Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev').split()
NUM = {b: i + 1 for i, b in enumerate(BOOKS)}
BEST, VOTES = 8, 2


def short(ref):
    a, _, b = ref.partition('-')
    book, c, v = a.split('.')
    out = f'{NUM[book]}.{c}.{v}'
    if b:
        book2, c2, v2 = b.split('.')
        if book2 == book and (c2, v2) != (c, v):
            out += f'-{v2}' if c2 == c else f'-{c2}.{v2}'
    return out


refs = collections.defaultdict(list)
for line in open(sys.argv[1], encoding='utf-8').read().splitlines()[1:]:
    p = line.split('\t')
    if len(p) >= 3 and int(p[2]) >= VOTES:
        refs[p[0]].append((-int(p[2]), len(refs[p[0]]), p[1]))
books = collections.defaultdict(dict)
for frm, to in refs.items():
    book, c, v = frm.split('.')
    books[NUM[book]][f'{c}:{v}'] = ' '.join(short(r[2]) for r in sorted(to)[:BEST])
out = pathlib.Path(__file__).parent.parent / 'data' / 'xrefs'
out.mkdir(parents=True, exist_ok=True)
for n, vs in books.items():
    vs = dict(sorted(vs.items(), key=lambda kv: [int(x) for x in kv[0].split(':')]))
    (out / f'{n:02}.json').write_text(json.dumps(vs, separators=(',', ':')) + '\n')
print(len(books), 'books,', sum(map(len, books.values())), 'verses')
