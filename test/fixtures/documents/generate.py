"""Regenerate synthetic reader samples on Windows with Pillow and Microsoft JhengHei.
No user documents, Office installation, or web access required.
"""
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
from hashlib import sha256
import json
import sys
import zlib
from PIL import Image, ImageDraw, ImageFont

DEST = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent
DEST.mkdir(exist_ok=True, parents=True)
FONT = ImageFont.truetype("msjh.ttc", 56)


def docx():
    ns = 'http://schemas.openxmlformats.org/'
    rel = ns + 'officeDocument/2006/relationships'
    ct = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'
    main = f'''<w:document xmlns:w="{ns}wordprocessingml/2006/main"
        xmlns:a="{ns}drawingml/2006/main" xmlns:r="{rel}"
        xmlns:wp="{ns}drawingml/2006/wordprocessingDrawing" xmlns:pic="{ns}drawingml/2006/picture">
        <w:body><w:p><w:r><w:t>甲-17</w:t></w:r></w:p>
        <w:p><w:r><w:drawing><wp:inline><wp:extent cx="914400" cy="914400"/>
        <wp:docPr id="1" name="Square"/><a:graphic><a:graphicData uri="{ns}drawingml/2006/picture">
        <pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="square.png"/><pic:cNvPicPr/></pic:nvPicPr>
        <pic:blipFill><a:blip r:embed="img1"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
        <pic:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>
        </a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>
        <w:tbl><w:tblGrid><w:gridCol w:w="2400"/></w:tblGrid><w:tr><w:tc><w:p><w:r><w:t>乙-23</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
        <w:p><w:r><w:drawing><a:blip r:link="remote"/></w:drawing></w:r></w:p></w:body></w:document>'''
    blue = BytesIO()
    Image.new("RGB", (96, 96), (0, 0, 255)).save(blue, "PNG")
    with ZipFile(DEST / "mixed.docx", "w") as archive:
        for name, data in {
            '[Content_Types].xml': f'<Types xmlns="{ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="{ct}"/></Types>',
            '_rels/.rels': f'<Relationships xmlns="{ns}package/2006/relationships"><Relationship Id="main" Type="{rel}/officeDocument" Target="word/document.xml"/></Relationships>',
            'word/document.xml': main,
            'word/_rels/document.xml.rels': f'<Relationships xmlns="{ns}package/2006/relationships"><Relationship Id="img1" Type="{rel}/image" Target="media/square.png"/><Relationship Id="remote" Type="{rel}/image" TargetMode="External" Target="https://example.invalid/no.png"/></Relationships>',
            'word/media/square.png': blue.getvalue(),
        }.items():
            archive.writestr(ZipInfo(name), data, compress_type=ZIP_DEFLATED)


def stream(data, extra=b""):
    return b'<< /Length %d ' % len(data) + extra + b' >>\nstream\n' + data + b'\nendstream'


def pdf(name, labels, text_layer=False):
    # Draw the same bitmap in both engines. The optional hidden text layer
    # has an explicit character map, with no dependency on CJK fonts in a PDF viewer.
    objs = [b'<< /Type /Catalog /Pages 2 0 R >>', None]
    objs.append(b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /ToUnicode 4 0 R >>')
    objs.append(stream(b'''/CIDInit /ProcSet findresource begin
12 dict begin begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Marker def /CMapType 2 def
1 begincodespacerange
<00> <FF>
endcodespacerange
5 beginbfchar
<41> <6D77>
<42> <6E2F>
<2D> <002D>
<31> <0031>
<39> <0039>
endbfchar
endcmap CMapName currentdict /CMap defineresource pop end end'''))
    pages = []
    for n, label in enumerate(labels):
        image = Image.new('RGB', (800, 420), 'white')
        draw = ImageDraw.Draw(image)
        if label == 'triangle':
            draw.polygon([(400, 40), (180, 340), (620, 340)], fill='red')
        else:
            draw.text((80, 140), label, font=FONT, fill="black")
        i = len(objs) + 1
        pages.append(b'%d 0 R' % i)
        objs.append(b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 210] /Resources << /XObject << /Pic %d 0 R >> /Font << /F1 3 0 R >> >> /Contents %d 0 R >>' % (i+1, i+2))
        objs.append(stream(zlib.compress(image.tobytes()), b'/Type /XObject /Subtype /Image /Filter /FlateDecode /ColorSpace /DeviceRGB /BitsPerComponent 8 /Width 800 /Height 420'))
        content = b'q 400 0 0 210 0 0 cm /Pic Do Q'
        if n == 0 and text_layer:
            content += b'\nBT /F1 28 Tf 3 Tr 40 100 Td (AB-19) Tj ET'
        objs.append(stream(content))
    objs[1] = b'<< /Type /Pages /Count %d /Kids [' % len(pages) + b' '.join(pages) + b'] >>'
    out = bytearray(b'%PDF-1.5\n%\xe2\xe3\xcf\xd3\n')
    positions = [b'0000000000 65535 f \n']
    for n, obj in enumerate(objs, 1):
        positions.append(b'%010d 00000 n \n' % len(out))
        out.extend(b'%d 0 obj\n' % n + obj + b'\nendobj\n')
    start = len(out)
    out.extend(b'xref\n0 %d\n' % len(positions) + b''.join(positions))
    out.extend(b'trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n' % (len(positions), start))
    (DEST / name).write_bytes(out)


docx()
pdf('mixed.pdf', ['海港-19', 'triangle'], True)
pdf('scans.pdf', ['藍橋 731', 'Dock 42'])
pdf('languages.pdf', ['海港-19', '蓝桥 731', ''], True)
samples = [
    ('mixed.docx', 'D01', ['甲-17', 'blue square', '乙-23'], ['external']),
    ('mixed.pdf', 'D02', ['海港-19', 'red triangle'], []),
    ('scans.pdf', 'D03', ['藍橋 731', 'Dock 42'], []),
    ('languages.pdf', 'D03', ['海港-19', '蓝桥 731', ''], []),
]
manifest = [dict(file=f, case=case, sha256=sha256((DEST/f).read_bytes()).hexdigest(),
                 expected=values, warnings=w) for f, case, values, w in samples]
(DEST / 'fixtures.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+'\n', encoding='utf8', newline='\n')
