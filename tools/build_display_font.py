"""Build the original HOTLINE CUT display face (Latin/Cyrillic capitals + digits).
Optional authoring tool: pip install fonttools brotli shapely. Not needed by game/CI.
Glyphs are drawn here from original angular skeletons, not traced from another font.
"""
from pathlib import Path
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from shapely.geometry import LineString
from shapely.ops import unary_union
from shapely.geometry.polygon import orient

# Coordinates on a 440 x 700 modular grid; open joins and clipped corners.
paths = {
'A': ['0,0 0,560 100,700 340,700 440,560 440,0','0,300 440,300'],
'B': ['0,0 0,700 330,700 440,590 440,460 330,350 0,350','330,350 440,240 440,110 330,0 0,0'],
'C': ['440,700 110,700 0,590 0,110 110,0 440,0'],
'D': ['0,0 0,700 310,700 440,570 440,130 310,0 0,0'],
'E': ['440,700 0,700 0,0 440,0','0,350 340,350'],
'F': ['440,700 0,700 0,0','0,350 340,350'],
'G': ['440,700 110,700 0,590 0,110 110,0 440,0 440,300 240,300'],
'H': ['0,0 0,700','440,0 440,700','0,350 440,350'],
'I': ['110,700 330,700','220,700 220,0','110,0 330,0'],
'J': ['440,700 440,120 320,0 110,0 0,110'],
'K': ['0,0 0,700','440,700 0,290','160,440 440,0'],
'L': ['0,700 0,0 440,0'],
'M': ['0,0 0,700 220,420 440,700 440,0'],
'N': ['0,0 0,700 440,0 440,700'],
'O': ['110,700 330,700 440,590 440,110 330,0 110,0 0,110 0,590 110,700'],
'P': ['0,0 0,700 330,700 440,590 440,450 330,340 0,340'],
'Q': ['110,700 330,700 440,590 440,110 330,0 110,0 0,110 0,590 110,700','260,190 470,-40'],
'R': ['0,0 0,700 330,700 440,590 440,450 330,340 0,340','240,340 440,0'],
'S': ['440,700 110,700 0,590 0,460 110,350 330,350 440,240 440,110 330,0 0,0'],
'T': ['0,700 440,700','220,700 220,0'],
'U': ['0,700 0,110 110,0 330,0 440,110 440,700'],
'V': ['0,700 220,0 440,700'],
'W': ['0,700 40,0 220,270 400,0 440,700'],
'X': ['0,700 440,0','0,0 440,700'],
'Y': ['0,700 220,350 440,700','220,350 220,0'],
'Z': ['0,700 440,700 0,0 440,0'],
'0': ['110,700 330,700 440,590 440,110 330,0 110,0 0,110 0,590 110,700','80,110 360,590'],
'1': ['80,570 220,700 220,0','70,0 370,0'],
'2': ['0,590 110,700 330,700 440,590 440,440 0,0 440,0'],
'3': ['0,700 330,700 440,590 440,460 330,350 180,350','330,350 440,240 440,110 330,0 0,0'],
'4': ['0,700 0,300 440,300','440,700 440,0'],
'5': ['440,700 0,700 0,350 330,350 440,240 440,110 330,0 0,0'],
'6': ['440,700 110,700 0,590 0,110 110,0 330,0 440,110 440,240 330,350 0,350'],
'7': ['0,700 440,700 110,0'],
'8': ['110,700 330,700 440,590 440,460 330,350 110,350 0,460 0,590 110,700','110,350 0,240 0,110 110,0 330,0 440,110 440,240 330,350'],
'9': ['440,350 110,350 0,460 0,590 110,700 330,700 440,590 440,110 330,0 0,0'],
'-': ['60,350 380,350'], '/': ['0,0 440,700'], '.': ['200,0 240,0'],
'Б': ['440,700 0,700 0,0 330,0 440,110 440,240 330,350 0,350'],
'Г': ['0,0 0,700 440,700'],
'Д': ['-30,-90 -30,0 470,0 470,-90','30,0 100,700 370,700 400,0'],
'Ж': ['0,700 220,350 0,0','440,700 220,350 440,0','220,700 220,0'],
'З': ['0,700 330,700 440,590 440,460 330,350 180,350','330,350 440,240 440,110 330,0 0,0'],
'И': ['0,700 0,0 440,700 440,0'],
'Й': ['0,700 0,0 440,700 440,0','140,870 220,820 300,870'],
'Л': ['0,0 90,700 440,700 440,0'],
'П': ['0,0 0,700 440,700 440,0'],
'У': ['0,700 220,350 440,700','220,350 220,110 110,0 0,0'],
'Ф': ['220,780 220,-80','100,620 340,620 440,520 440,180 340,80 100,80 0,180 0,520 100,620'],
'Ц': ['0,700 0,0 440,0 440,700','440,0 440,-110'],
'Ч': ['0,700 0,450 110,340 440,340','440,700 440,0'],
'Ш': ['0,700 0,0 440,0 440,700','220,700 220,0'],
'Щ': ['0,700 0,0 440,0 440,700','220,700 220,0','440,0 440,-110'],
'Ъ': ['-70,700 70,700 70,0 330,0 440,110 440,240 330,350 70,350'],
'Ы': ['0,700 0,0 200,0 280,80 280,270 200,350 0,350','440,700 440,0'],
'Ь': ['0,700 0,0 330,0 440,110 440,240 330,350 0,350'],
'Э': ['0,700 330,700 440,590 440,110 330,0 0,0','160,350 440,350'],
'Ю': ['0,700 0,0','0,350 180,350','260,700 360,700 440,620 440,80 360,0 260,0 180,80 180,620 260,700'],
'Я': ['440,0 440,700 110,700 0,590 0,450 110,340 440,340','200,340 0,0'],
}
for c, latin in {'А':'A','В':'B','Е':'E','К':'K','М':'M','Н':'H','О':'O','Р':'P','С':'C','Т':'T','Х':'X'}.items():
    paths[c] = paths[latin]
paths['Ё'] = paths['E'] + ['100,850 130,850','310,850 340,850']


def build():
    fb = FontBuilder(1000, isTTF=True)
    order = ['.notdef', 'space'] + [f'uni{ord(c):04X}' for c in paths]
    fb.setupGlyphOrder(order)
    cmap = {32: 'space', **{ord(c): f'uni{ord(c):04X}' for c in paths}}
    fb.setupCharacterMap(cmap)
    glyphs, metrics = {}, {}
    for name in order:
        pen = TTGlyphPen(None)
        c = next((c for c in paths if name == f'uni{ord(c):04X}'), None)
        strokes = []
        for path in paths.get(c, []):
            pts = [tuple(map(float, p.split(','))) for p in path.split()]
            strokes.append(LineString(pts).buffer(54, cap_style=2, join_style=3))
        if strokes:
            outline = unary_union(strokes)
            polygons = [outline] if outline.geom_type == 'Polygon' else outline.geoms
            for polygon in polygons:
                polygon = orient(polygon, sign=-1)
                for ring in [polygon.exterior, *polygon.interiors]:
                    pts = [(round(x+y*0.09+110),round(y+80)) for x,y in list(ring.coords)[:-1]]
                    pen.moveTo(pts[0])
                    for point in pts[1:]: pen.lineTo(point)
                    pen.closePath()
        glyphs[name] = pen.glyph()
        metrics[name] = (330 if name=='space' else 690, 35)
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=1000,descent=-200)
    fb.setupNameTable({'familyName':'Hotline Cut','styleName':'Regular','uniqueFontIdentifier':'HotlineCut-1.0',
                      'fullName':'Hotline Cut','psName':'HotlineCut','version':'Version 1.0',
                      'licenseDescription':'Original geometric glyphs. Dedicated to the public domain under CC0-1.0.'})
    fb.setupOS2(sTypoAscender=1000,sTypoDescender=-200,usWinAscent=1050,usWinDescent=200)
    fb.setupPost(); fb.setupMaxp()
    fb.font.flavor='woff2'
    out=Path(__file__).resolve().parents[1]/'src/fonts/hotline-cut.woff2'
    out.parent.mkdir(parents=True,exist_ok=True);fb.save(out)

if __name__=='__main__': build()
