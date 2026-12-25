# -*- coding: utf-8 -*-
"""Урьдчилсан хамгаалалтын илтгэл, сургуулийн 16 слайдын дарааллаар: python scripts/build_slides_16.py

Тэнхимийн загвар (templates/MUST_diplom_iltgel_zagvar.pptx) дээр, нүүр хуудасны дараа яг дараах дарааллаар:
   1 үндэслэл, зорилго, боломжууд      2 судалсан системүүд           3 use case
   4–6 UI загвар (вэб ×2, гар утас)     7 ERD                           8–9 activity (ажил; 5S аудит)
  10 шинжилгээний класс (control дэлгэрэнгүй, entity нэрээр)            11–13 sequence (ажил; аудит; сарын тайлан)
  14 state (WorkTask)                  15 объектын урсгалтай activity  16 дүгнэлт
Дараа нь «Баярлалаа», асуултад бэлтгэсэн нөөц слайдууд. Хөл хэсгийн дугаар нүүрийг тоолохгүй: 1–16 нь дээрх
дараалал.

Загварын слайдын текст, хүснэгт, өнгө, фонт хэвээр; зөвхөн «[...]» оронд агуулга орж, «зураг энд» хайрцагт
дипломын зураг (latex/Figures) байрлана. Нэг загварын слайдыг олон удаа ашиглахдаа засахаас өмнөх хэвийг нь
(pristine) хуулна. Activity диаграммууд слайдад хэвтээ хувилбараараа (make_slide_uml.py) орно.

Тоо бүр дипломын бичвэртэй ижил (FACTS). Туршилтын ажиллагаа, SUS хийгдээгүйг нуухгүй; UI зураг бүр демо
өгөгдөл гэдгийг слайд дээр бичнэ. Өмнөх 18 слайдын хувилбарыг build_slides_tpl.py (_old) үүсгэнэ.

Гаралт: output/Urdchilsan_hamgaalalt_iltgel.pptx
"""
import copy
import os

from PIL import Image
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.util import Cm, Pt

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # docs/diploma
TEMPLATE = os.path.join(HERE, 'templates', 'MUST_diplom_iltgel_zagvar.pptx')
FIG = os.path.join(HERE, 'latex', 'Figures')
OUT = os.path.join(HERE, 'output', 'Urdchilsan_hamgaalalt_iltgel.pptx')

AUTHOR = 'Б.Билгүүн'
FACTS = {
    'tests': {'unit': 1513 + 1631 + 223, 'uc': 151, 'e2e': 46},  # backend + вэб + утас; use-case; Playwright
    'fr': 22, 'nfr': 10, 'uc': 22, 'tables': 57, 'migrations': 73, 'bugs': 15, 'p95_ms': 197,
    'coverage': 78,  # backend use-case suite, statement (2026.12.10); вэб, утасны coverage хэмжээгүй
}
TOTAL = sum(FACTS['tests'].values())
BORDER = RGBColor(0xD9, 0xDE, 0xE6)
DEMO = 'Зураг: демо сангийн зохиомол өгөгдөл'

# Хэсгийн шошго (загварын «01 · ТАНИЛЦУУЛГА» хэлбэр)
INTRO, STUDY, END, BACKUP = '01 · ТАНИЛЦУУЛГА', '02 · СУДАЛГАА', '04 · ДҮГНЭЛТ', 'НӨӨЦ'
ANALYSIS = DESIGN = '03 · ШИНЖИЛГЭЭ БА ЗОХИОМЖ'  # 3–15-р слайд нэг хэсэг (загварын шошготой ижил)
CARD_SHIFT = Cm(1.15)  # зургийг нарийсгаж, баруун картуудыг өргөсгөнө: картын текст нэг мөрт багтана


def num(value):
    return f'{value:,}'.replace(',', ' ')


# ── Загварын shape-уудыг өөрчлөх туслахууд (build_slides_tpl.py-тай ижил дүрэм) ──────────────────────────


def shape(slide, shape_id):
    """Загварын shape-ыг id-аар нь (загвар засагдахад нэрээс тогтвортой)."""
    return next(item for item in slide.shapes if item.shape_id == shape_id)


def put_runs(paragraph, parts):
    """Догол мөрийн run-уудыг `parts`-аар солино; run бүр загварын фонт, өнгө, тодролоо хадгална."""
    runs = paragraph.runs
    for index, part in enumerate(parts):
        if index < len(runs):
            runs[index].text = part
        else:
            paragraph._p.append(copy.deepcopy(runs[-1]._r))
            paragraph.runs[-1].text = part
    for extra in paragraph.runs[len(parts):]:
        extra._r.getparent().remove(extra._r)


def lines(target, items, height=None, size=None):
    """Текст хайрцгийг мөрүүдээр бөглөнө (мөр нь str эсвэл run-уудын жагсаалт). `size` өгвөл фонтыг багасгана."""
    frame = target.text_frame
    body = frame._txBody
    while len(frame.paragraphs) < len(items):
        body.append(copy.deepcopy(frame.paragraphs[-1]._p))
    while len(frame.paragraphs) > len(items):
        body.remove(frame.paragraphs[-1]._p)
    for paragraph, item in zip(frame.paragraphs, items):
        put_runs(paragraph, [item] if isinstance(item, str) else item)
        if size:
            for run in paragraph.runs:
                run.font.size = Pt(size)
    if height is not None:
        target.height = height


def set_text(slide, shape_id, *items, height=None, size=None):
    lines(shape(slide, shape_id), list(items), height, size)


def remove(item):
    item._element.getparent().remove(item._element)


def picture_in(slide, box, name, pad=Cm(0.15), keep_box=False):
    """«Зураг энд» хайрцгийн оронд зургийг харьцааг нь хадгалж голлуулан тавина."""
    path = os.path.join(FIG, name)
    width, height = Image.open(path).size
    left, top = box.left + pad, box.top + pad
    room_w, room_h = box.width - 2 * pad, box.height - 2 * pad
    scale = min(room_w / width, room_h / height)
    w, h = int(width * scale), int(height * scale)
    pic = slide.shapes.add_picture(path, left + (room_w - w) // 2, top + (room_h - h) // 2, w, h)
    pic.line.color.rgb = BORDER
    pic.line.width = Pt(0.75)
    if not keep_box:
        remove(box)
    return pic


def fill_table(frame, rows, row_height=None, widths=None):
    """Загварын хүснэгтийг мөрүүдээр бөглөнө; судал өнгө, фонт хэвээр. `widths` нь баганын жин."""
    table = frame.table
    tbl = table._tbl
    data_rows = list(tbl.tr_lst)[1:3]
    while len(tbl.tr_lst) < len(rows):
        tbl.append(copy.deepcopy(data_rows[(len(tbl.tr_lst) - 1) % len(data_rows)]))
    while len(tbl.tr_lst) > len(rows):
        tbl.remove(tbl.tr_lst[-1])
    for row, values in zip(table.rows, rows):
        for cell, value in zip(row.cells, values):
            put_runs(cell.text_frame.paragraphs[0], [value])
    if widths:
        total = sum(column.width for column in table.columns)
        for column, weight in zip(table.columns, widths):
            column.width = int(total * weight / sum(widths))
    if row_height:
        for row in list(table.rows)[1:]:
            row.height = row_height
    frame.height = sum(row.height for row in table.rows)


def notes(slide, text):
    """Илтгэгчийн тэмдэглэл; хуулсан слайдад загварын тэмдэглэлийн хайрцгийг хуулж нэмнэ."""
    page = slide.notes_slide
    if page.notes_text_frame is None and NOTES_BODY is not None:
        page.shapes._spTree.append(copy.deepcopy(NOTES_BODY))
    frame = page.notes_text_frame
    if frame is not None:
        frame.text = text


def snapshot(slide):
    """Слайдыг засахаас өмнөх хэв (shape-уудын XML хуулбар) — дахин ашиглах загвар."""
    return [copy.deepcopy(item._element) for item in slide.shapes]


def duplicate(layout, elements):
    """Загварын слайдын хэвээс (зөвхөн текст, хайрцаг; зураггүй) шинэ слайд үүсгэнэ."""
    slide = prs.slides.add_slide(layout)
    for item in list(slide.shapes):
        remove(item)
    tree = slide.shapes._spTree
    for element in elements:
        tree.insert_element_before(copy.deepcopy(element), 'p:extLst')
    return slide


def add_element(slide, element):
    slide.shapes._spTree.insert_element_before(copy.deepcopy(element), 'p:extLst')
    return slide.shapes[-1]


def clone_table(slide, element, left, top, width):
    """Загварын хүснэгтийн хэвийг (засахаас өмнөх XML) өөр слайдад хуулна."""
    frame = add_element(slide, element)
    frame.left, frame.top, frame.width = left, top, width
    return frame


def stretch(frame, width):
    columns = list(frame.table.columns)
    total = sum(column.width for column in columns)
    for column in columns:
        column.width = int(column.width * width / total)
    frame.width = width


def replace_everywhere(old, new):
    for slide in prs.slides:
        for item in slide.shapes:
            if item.has_text_frame:
                for paragraph in item.text_frame.paragraphs:
                    for run in paragraph.runs:
                        if old in run.text:
                            run.text = run.text.replace(old, new)


# ── Слайдын хэв маяг ──────────────────────────────────────────────────────────────────────────────────


def heading(slide, section, title):
    set_text(slide, 2, section)
    set_text(slide, 3, title)


def diagram_cards(slide, section, title, image, card1, card2, note, card1_h=None):
    """Зураг + баруун талын хоёр карт (загварын 8–11-р слайдын хэв). card = (гарчиг, [мөрүүд])."""
    heading(slide, section, title)
    shape(slide, 4).width -= CARD_SHIFT
    for sid in (5, 6, 7, 8, 9, 10):
        shape(slide, sid).left -= CARD_SHIFT
        shape(slide, sid).width += CARD_SHIFT
    picture_in(slide, shape(slide, 4), image)
    if card1_h:  # дээд картыг намсгаж, доод картад зай өгнө
        delta = shape(slide, 5).height - card1_h
        shape(slide, 5).height = card1_h
        for sid in (8, 9, 10):
            shape(slide, sid).top -= delta
        shape(slide, 8).height += delta
    set_text(slide, 6, card1[0])
    set_text(slide, 7, *card1[1], height=shape(slide, 5).height - Cm(1.3), size=card1[2] if len(card1) > 2 else None)
    set_text(slide, 9, card2[0])
    set_text(slide, 10, *card2[1], height=shape(slide, 8).height - Cm(1.3), size=card2[2] if len(card2) > 2 else None)
    notes(slide, note)


def wide_diagram(section, title, image, label, text, note):
    """Бүтэн өргөнтэй зураг ба доор нь нэг мөр гол санаа (загварын нөөц слайдын хэв + 13-р слайдын мөр)."""
    slide = duplicate(WIDE_LAYOUT, WIDE)
    heading(slide, section, title)
    box = shape(slide, 4)
    box.height = Cm(9.7)
    picture_in(slide, box, image)
    line = add_element(slide, TAKEAWAY)
    line.top, line.height = Cm(15.2), Cm(1.6)
    lines(line, [[label, ' ' + text]])
    notes(slide, note)
    return slide


# ── Загвар ачаалах, дахин ашиглах хэвүүд ────────────────────────────────────────────────────────────────

prs = Presentation(TEMPLATE)
S = list(prs.slides)
NOTES_BODY = next((copy.deepcopy(item._element) for item in S[0].notes_slide.placeholders
                   if item.placeholder_format.type == 2), None)  # 2 = BODY
CARDS, CARDS_LAYOUT = snapshot(S[8]), S[8].slide_layout   # зураг + хоёр карт
WIDE, WIDE_LAYOUT = snapshot(S[18]), S[18].slide_layout    # бүтэн өргөнтэй хайрцаг
TAKEAWAY = copy.deepcopy(shape(S[12], 10)._element)         # «Live demo: ...» мөр: тод шошго + текст
TABLE_WIDE = copy.deepcopy(shape(S[5], 8)._element)         # 3 баганатай хүснэгтийн хэв (нөөц слайдад)
TABLE_TEST = copy.deepcopy(shape(S[13], 13)._element)       # 4 баганатай хүснэгтийн хэв
replace_everywhere('[Овог Нэр]', AUTHOR)  # хөл хэсэг бүр
for element in CARDS + WIDE + [TAKEAWAY]:   # хуулбар хэвүүдийн хөлд ч нэр
    for node in element.iter('{http://schemas.openxmlformats.org/drawingml/2006/main}t'):
        if node.text and '[Овог Нэр]' in node.text:
            node.text = node.text.replace('[Овог Нэр]', AUTHOR)

order = []  # илтгэлийн эцсийн дараалал

# ── Нүүр ──────────────────────────────────────────────────────────────────────────────────────────────
s = S[0]
set_text(s, 6, 'Байгууллагын бүтээмжийг дэмжих платформ хөгжүүлэлт')
set_text(s, 7, 'Development of a Platform to Support Organizational Productivity')
shape(s, 7).top = Cm(11.35)
set_text(s, 10, AUTHOR, 'B190910014')
set_text(s, 12, 'Доктор (Ph.D), дэд профессор', 'Г.Ганчимэг')
shape(s, 11).width = shape(s, 12).width = Cm(9.4)
set_text(s, 14, 'Улаанбаатар', '2026 оны 12 сар')
for sid in (13, 14):
    shape(s, sid).left = Cm(19.6)
notes(s, 'Сайн байна уу. Би Программ хангамжийн инженерчлэлийн оюутан Б.Билгүүн. «Байгууллагын бүтээмжийг '
         'дэмжих платформ хөгжүүлэлт» сэдэвт дипломын ажлаа танилцуулна. Удирдагч багш доктор (Ph.D), дэд '
         'профессор Г.Ганчимэг.')
order.append(s)

# ── 1. Үндэслэл, зорилго, боломжууд (загварын «Зорилго ба зорилтууд» слайд) ─────────────────────────────
s = S[3]
heading(s, INTRO, 'Үндэслэл, зорилго, боломжууд')
shape(s, 4).height = Cm(4.35)
set_text(s, 5, 'Үндэслэл')
set_text(s, 6, '5S, lean нэвтрүүлсэн байгууллагад аудит цаасаар хийгдэж, илэрсэн дутагдал хариуцагчгүй үлддэг; '
               'ажил ам, чатаар өгөгдөж, сарын тайланг гараар нэгтгэдэг. Судалсан таван системийн аль нь ч эдгээрийг '
               'монгол хэлээр, өөрийн серверт нэгтгэдэггүй.', height=Cm(2.2))
# «Зорилго» картыг зүүн, «Боломжууд» жагсаалтыг баруун тийш: уншигдах дараалал үндэслэл → зорилго → боломж.
for sid, left in ((9, 2.28), (10, 2.99), (11, 2.99)):
    shape(s, sid).left = Cm(left)
shape(s, 9).top, shape(s, 9).height = Cm(9.95), Cm(6.7)
shape(s, 10).top, shape(s, 11).top = Cm(10.4), Cm(11.5)
for sid in (9, 10, 11):  # зорилгын бичвэр картандаа багтана
    shape(s, sid).width += Cm(1.7)
set_text(s, 10, 'Зорилго')
set_text(s, 11, '5S, ажлын удирдлага, тайланг нэгтгэж, менежерт ажлыг оноож хянах, ажилтанд гар утаснаас хөтлөх, '
                'тайланг автоматаар гаргах вэб ба гар утасны платформ бүтээх.', height=Cm(4.6))
for sid in (7, 8):
    shape(s, sid).left, shape(s, sid).width = Cm(14.3), Cm(17.3)
shape(s, 7).top, shape(s, 8).top = Cm(9.95), Cm(11.05)
set_text(s, 7, 'Боломжууд')
set_text(s, 8,
         'QR-аар 5S аудит, улаан шошго — сүлжээгүй үед ч',
         'Оноо 85%-иас доош бол засах ажил автоматаар',
         'Ажил оноох, хянах; өглөөний сануулга, хурлын самбар',
         'Өдөр, долоо хоног, сарын тайлан; K1–K6 автоматаар',
         'Gemba явалт, сайжруулалтын санаа',
         'Монгол, англи хэл; вэб ба Android; өөрийн серверт', height=Cm(5.4))
notes(s, '5S, lean нэвтрүүлсэн байгууллагад аудит цаасаар хийгдэж, дутагдал хариуцагчгүй үлддэг, тайланг гараар '
         'нэгтгэдэг. Зорилго: эдгээрийг нэг платформд нэгтгэх. Гол боломжууд: QR-аар аудит (сүлжээгүй үед ч), '
         'босгоос доош оноонд засах ажил автоматаар, сануулга, тайлан, K1–K6 үзүүлэлт.')
order.append(s)

# ── 2. Судалсан системүүд ──────────────────────────────────────────────────────────────────────────────
s = S[4]
heading(s, STUDY, 'Судалсан системүүд')
fill_table(shape(s, 4), [
    ['Систем', 'Гол чиглэл', 'Давуу тал', 'Дутагдал', 'Монгол хэл'],
    ['SafetyCulture', 'Аудит, шалгах хуудас', 'Утаснаас, сүлжээгүй горим', 'Ажил, тайлан, санаа сул', 'Үгүй'],
    ['Weekdone', 'OKR, 7 хоногийн тайлан', 'Тайлангийн дадал', '5S, аудитгүй', 'Үгүй'],
    ['Asana / Trello', 'Ажлын удирдлага', 'Оноох, самбар, сануулга', 'Lean, аудитгүй', 'Үгүй'],
    ['KaiNexus', 'Тасралтгүй сайжруулалт', 'Санааны урсгал', 'Аудит, офлайнгүй', 'Үгүй'],
    ['Tervene', 'Lean удирдлага, Gemba', 'Хурал, Gemba бүрэн', 'Өөрийн серверт үгүй', 'Үгүй'],
    ['Энэ систем', '5S, ажил, санаа, тайлан', 'Аудит → ажил, офлайн', 'Туршигдаагүй', 'Тийм'],
], row_height=Cm(0.98), widths=[4.7, 6.5, 6.7, 6.3, 3.7])
shape(s, 5).top = Cm(13.7)
set_text(s, 5, ['Дүгнэлт:', ' 5S аудит, ажил, тайланг монгол хэлээр, өөрийн серверт нэгтгэж, аудитаас засах ажлыг '
                'автоматаар үүсгэдэг систем алга — энэ хоосон зайг платформ нөхнө.'])
notes(s, 'Таван системийг нээлттэй баримт бичгээр нь судлав (дипломын 1.3). SafetyCulture аудитаараа, Weekdone '
         'тайлангаараа, Asana ажлын удирдлагаараа, KaiNexus сайжруулалтаараа, Tervene lean удирдлагаараа давуу. '
         'Нэг ч нь бүгдийг нэг дор, монгол хэлээр, өөрийн серверт хийдэггүй. Манай сул тал: бодит байгууллагад '
         'туршигдаагүй.')
order.append(s)

# ── 3. Use case ────────────────────────────────────────────────────────────────────────────────────────
s = S[7]
heading(s, ANALYSIS, 'Use case диаграм')
picture_in(s, shape(s, 4), 'usecase_slide.png')
set_text(s, 7, 'Ажилтан, Менежер, Админ, цагийн хуваарь', height=Cm(1.9))
set_text(s, 10, 'UC-08 5S аудит хийх', 'UC-09 Ажил оноож хянах', 'UC-12 Gemba явалт', 'UC-16 Сарын тайлан',
         f'… нийт {FACTS["uc"]} use case', height=Cm(4.6))
notes(s, f'{FACTS["uc"]} use case; дээд дүр доод дүрийн бүх use case-ийг өвлөнө. Use case бүр бодит PostgreSQL '
         'дээр ажилладаг хүлээн авах тесттэй.')
order.append(s)

# ── 4–6. UI загвар (бүх дэлгэцийн зураг демо өгөгдөлтэй) ─────────────────────────────────────────────────
s = duplicate(CARDS_LAYOUT, CARDS)
diagram_cards(s, DESIGN, 'UI загвар: «Миний өдөр» (вэб)', 'ui_dashboard.png',
              ('Хэрэглэгч', ['Менежер · вэб']),
              ('Гол үйлдэл', ['4 гол тоо', 'Шийдвэр хүлээж буй зүйлс', 'Багийн ачаалал',
                              DEMO]),
              'Нэвтэрсний дараах нүүр хуудас. Менежер өнөөдөр шийдэх зүйлээ, багийн ачааллыг харна; ажилтанд өөрийнх нь '
              'өнөөдрийн болон хоцорсон ажил гарна. '
              'Дэлгэцийн зураг демо сангийн зохиомол өгөгдөлтэй.', card1_h=Cm(3.0))
order.append(s)

s = duplicate(CARDS_LAYOUT, CARDS)
diagram_cards(s, DESIGN, 'UI загвар: 5S талбайнууд (вэб)', 'ui_fives.png',
              ('Хэрэглэгч', ['Менежер, админ · вэб']),
              ('Гол үйлдэл', ['Оноо, өөрчлөлт, муруй', '85%-д хүрээгүй нь түрүүнд', 'Засвар руу шууд орох', DEMO]),
              'Талбай бүр нэг карт: сүүлийн оноо, өмнөхөөс өөрчлөгдсөн хэмжээ, сүүлийн 12 шалгалт, хариуцагч. Стандартад '
              'хүрээгүй талбай түрүүнд гарна. Зураглалын харагдацад бүс зурж, QR шошго хэвлэнэ. Зураг демо өгөгдөлтэй.', card1_h=Cm(3.0))
order.append(s)

s = S[12]
heading(s, DESIGN, 'UI загвар: гар утасны апп (ажилтан)')
for box_id, caption_id, image, caption in (
        (4, 5, 'mob_today.png', 'Өнөөдөр: ажил, сануулга'),
        (6, 7, 'mob_audit.png', '5S шалгалт: нэг дэлгэцэнд нэг асуулт'),
        (8, 9, 'mob_result.png', 'Дүн: дутуу зүйл, хэн, хэзээ засах')):
    picture_in(s, shape(s, box_id), image)
    set_text(s, caption_id, caption)
set_text(s, 10, ['Демо:', ' вэб ба Android апп амьдаар, нөөц бичлэгтэй. ' + DEMO + '.'])
notes(s, 'Ажилтан утаснаас өнөөдрийн ажлаа харж, QR-аар аудит хийж, ажлаа дуусгана. Дутуу зүйл талбайн '
         'нээлттэй засварт нэмэгдэнэ, байхгүй бол шинэ ажил болно. Сүлжээгүй үед бичилт утсанд '
         'хадгалагдаж, сүлжээ ормогц нэг л удаа илгээгдэнэ. Зургууд демо өгөгдөлтэй.')
order.append(s)

# ── 7. ERD ─────────────────────────────────────────────────────────────────────────────────────────────
s = S[9]
diagram_cards(s, DESIGN, 'Өгөгдлийн сангийн ERD', 'er.png',
              ('Схем', ['PostgreSQL', f'{FACTS["tables"]} хүснэгт, {FACTS["migrations"]} migration']),
              ('Гол хүснэгт', ['organizations, users', 'work_tasks', 'audit_runs, audit_templates',
                               'five_s_layouts (бүс JSONB)', 'monthly_report_closes'], 14),
              '', card1_h=Cm(3.6))
notes(s, 'Бүх хүснэгт organizationId-аар байгууллагад харьяалагдаж, хүсэлт бүр хэрэглэгчийн байгууллагаар '
         'шүүгдэнэ. Ажил sourceType, sourceId-аар аудит, Gemba, санаанаас үүссэнээ хадгална.')
order.append(s)

# ── 8–9. Activity ──────────────────────────────────────────────────────────────────────────────────────
order.append(wide_diagram(
    ANALYSIS, 'Activity диаграм: ажил оноох, гүйцэтгэх', 'activity_task_slide.png', 'Гол санаа:',
    'хугацаа хэтэрсэн ажил өглөөний сануулгад автоматаар орж, дууссан ажлын completedAt сарын тайланд тусна.',
    'Менежер ажлыг хариуцагч, хугацаатай оноож, систем эрхийг шалгаад мэдэгдэнэ. Ажилтан утас эсвэл вэбээс '
    'гүйцэтгэнэ. Хугацаа хэтэрсэн бол өглөөний сануулгад «хоцорсон» бүлгээр орно. Дууссан ажил сарын тайланд '
    'тусна.'))
order.append(wide_diagram(
    ANALYSIS, 'Activity диаграм: 5S аудит → засах ажил', 'activity_audit_slide.png', 'Гол санаа:',
    'сүлжээгүй үед аудит утсанд хадгалагдаж нэг л удаа илгээгдэнэ; оноо 85%-иас доош бол хариуцагчид 7 хоногийн '
    'засах ажил үүсч, менежер баталгаажуулна.',
    'Ажилтан QR уншуулж шалгах хуудсыг бөглөнө. Сүлжээгүй бол outbox-д хадгалж, сүлжээ сэргэхэд ижил '
    'Idempotency-Key-ээр илгээнэ. Сервер оноог хариултаас өөрөө тооцож, 85%-иас доош бол талбайн хариуцагчид '
    'засах ажил үүсгэнэ (70%-иас доош бол яаралтай). Засварыг гүйцэтгэгчээс өөр менежер баталгаажуулна.'))

# ── 10. Шинжилгээний класс: control дэлгэрэнгүй, entity нэрээр ─────────────────────────────────────────
s = duplicate(CARDS_LAYOUT, CARDS)
diagram_cards(s, ANALYSIS, 'Шинжилгээний класс диаграм', 'analysis_bce.png',
              ('Entity', ['AuditRun, AuditTemplate, FiveSLayout, WorkTask, User, Notification, MonthlyClose'], 12),
              ('Control', ['AuditRecords — оноо, засах ажил', 'OperationsService — ажил, sign-off',
                           'DailyReminderService — сануулга', 'MonthlyMeasurements — K1–K6',
                           'Outbox (утас) — офлайн дараалал'], 13),
              'Boundary–control–entity загвар. Бизнесийн дүрэм control классуудад төвлөрнө: AuditRecords оноог '
              'хариултаас серверт тооцож, 85%-иас доош бол засах ажил үүсгэнэ; OperationsService ажлыг хадгалж, '
              'засварыг гүйцэтгэгчээс өөр менежерээр баталгаажуулна; DailyReminderService өглөөний сануулга; '
              'MonthlyMeasurements K1–K6; утсан дахь Outbox сүлжээгүй үеийн бичилтийг дараалалд хадгална. Entity '
              'классуудын шинж чанар ERD-д.', card1_h=Cm(3.6))
order.append(s)

# ── 11–13. Sequence ────────────────────────────────────────────────────────────────────────────────────
s = S[10]
diagram_cards(s, DESIGN, 'Sequence диаграм: ажил оноох', 'seq_task.png',
              ('Оролцогч', ['Менежер, вэб, PermissionsGuard, OperationsService, Notifications, ажилтан'], 12),
              ('Гол алхам', ['POST /api/tasks', 'Эрх шалгана; эрхгүй бол 403', 'Хадгалж хариуцагчид мэдэгдэнэ',
                             'Төлөвийг PATCH-аар шинэчилнэ'], 14),
              'Менежер вэбээс ажил үүсгэнэ. PermissionsGuard tasks:create эрхийг шалгаж, эрхгүй бол 403 буцаана. '
              'OperationsService ажлыг хадгалж хариуцагчид мэдэгдэл илгээнэ.', card1_h=Cm(3.9))
order.append(s)

s = duplicate(CARDS_LAYOUT, CARDS)
diagram_cards(s, DESIGN, 'Sequence диаграм: 5S аудит (гар утас)', 'seq_audit.png',
              ('Оролцогч', ['Ажилтан, апп, Outbox, Controller, OperationsService, Notifications'], 12),
              ('Гол алхам', ['QR → бүс, шалгах хуудас', 'Сүлжээгүй бол Outbox-д', 'Сервер оноо тооцож хадгална',
                             '< 85% бол засах ажил']),
              'QR уншуулахад апп бүсийн шалгах хуудсыг авна. Илгээхэд сүлжээгүй бол Outbox-д хадгалж дахин '
              'илгээнэ. Сервер оноо тооцож, бүсийн оноог шинэчилж, босгоос доош бол засах ажил үүсгэж мэдэгдэнэ.',
              card1_h=Cm(3.9))
order.append(s)

s = duplicate(CARDS_LAYOUT, CARDS)
diagram_cards(s, DESIGN, 'Sequence диаграм: сарын тайлан хаах', 'seq_close.png',
              ('Оролцогч', ['Cron, ReportArchiveService, MonthlyReport, monthly_report_closes, менежер'], 12),
              ('Гол алхам', ['Цаг тутам байгууллага бүрээр', 'Хаах өдөр бол өнгөрсөн сар', 'Хуулбарыг хадгална',
                             'Менежер хаагдсан тайлан']),
              'Cron цаг тутам ажиллаж, байгууллага бүрийн цагийн бүс, хаах өдрийг шалгана. Хаах өдөр болсон бол '
              'өнгөрсөн сарын бүртгэлийн хуулбарыг хадгалж, тайланг дараа нь өөрчлөгдөхгүй болгоно.',
              card1_h=Cm(4.3))
order.append(s)

# ── 14. State ──────────────────────────────────────────────────────────────────────────────────────────
s = duplicate(CARDS_LAYOUT, CARDS)
diagram_cards(s, DESIGN, 'State диаграм: ажил (WorkTask)', 'state_task.png',
              ('Төлөв', ['Backlog, Todo, In progress, Review, Done, баталгаажсан'], 12),
              ('Дүрэм', ['Анхдагч төлөв todo', 'Done → completedAt', 'Аудитын ажлыг менежер батална',
                         'Хоцорсон нь сануулгад']),
              'Ажил анхдагчаар todo төлөвтэй үүснэ; аудит, Gemba, санаанаас үүсэх ажил ч мөн. Done болоход '
              'completedAt хадгалагдаж сарын тайланд тусна. Аудитаас үүссэн ажлыг зөвхөн done үед, гүйцэтгэгчээс өөр '
              'менежер баталгаажуулна.', card1_h=Cm(3.9))
order.append(s)

# ── 15. Объектын урсгалтай activity ────────────────────────────────────────────────────────────────────
order.append(wide_diagram(
    ANALYSIS, 'Объектын урсгалтай activity диаграм', 'activity_objects_slide.png', 'Гол санаа:',
    'үйлдэл бүр объектын төлөвийг өөрчилнө: AuditRun draft → submitted; WorkTask todo → done → баталгаажсан.',
    'Тэгш өнцөгт нь объект ба түүний төлөв. Аудит илгээгдэхэд AuditRun оноотой болж бүсийн оноог шинэчилнэ; '
    'босгоос доош бол WorkTask үүсч, хариуцагч дуусгахад completedAt, менежер баталгаажуулахад fixSignedOffAt '
    'хадгалагдана.'))

# ── 16. Дүгнэлт ────────────────────────────────────────────────────────────────────────────────────────
s = S[15]
heading(s, END, 'Дүгнэлт')
for sid in (4, 7, 10):
    shape(s, sid).height = Cm(3.9)
for sid, top in ((13, 9.75), (14, 10.32), (15, 11.45)):
    shape(s, sid).top = Cm(top)
shape(s, 13).height = Cm(4.6)
set_text(s, 6, '5S, ажил, тайлан нэг платформд', height=Cm(1.8))
set_text(s, 9, 'Аудит → засах ажил автоматаар', height=Cm(1.8))
set_text(s, 12, f'{num(TOTAL)} автомат тест; {FACTS["uc"]}/{FACTS["uc"]} use case; p95 {FACTS["p95_ms"]} мс',
         height=Cm(1.8))
set_text(s, 14, 'Ач холбогдол ба хязгаарлалт')
set_text(s, 15, 'Практик: 5S-ийн дутагдлыг хариуцагчтай ажил болгож, тайланг автоматжуулна; монгол хэлээр, өөрийн '
                'серверт. Хязгаарлалт: бодит байгууллагад туршилт, SUS үнэлгээ хийгдээгүй — хэмжих хэрэгсэл '
                'системд бэлэн.', height=Cm(2.8))
notes(s, 'Дипломын ажлаар 5S аудит, ажлын удирдлага, тайланг нэгтгэсэн платформыг зохион бүтээж хэрэгжүүлэв; '
         f'{num(TOTAL)} автомат тест давсан, {FACTS["uc"]} use case бүгд хүлээн авах тестээ давсан. Туршилтын '
         'байгууллагад нэвтрүүлж K1–K7, SUS-ийг хэмжих нь дараагийн алхам; энэ хэсэг хийгдээгүй.')
order.append(s)

# ── Баярлалаа ──────────────────────────────────────────────────────────────────────────────────────────
s = S[17]
set_text(s, 8, 'Оюутан')
set_text(s, 9, f'{AUTHOR} · B190910014')
shape(s, 9).width = Cm(7.4)
for sid in (10, 11):
    shape(s, sid).left = Cm(10.2)
set_text(s, 11, 'github.com/Zolnaiz/productivity-platform')
shape(s, 11).width = Cm(12.0)
for sid in (12, 13):
    shape(s, sid).left = Cm(23.0)
set_text(s, 13, 'mpo.mn/e-buteemj · вэб + Android')
shape(s, 13).width = Cm(8.6)
remove(shape(s, 14))  # QR кодын хоосон хайрцаг
notes(s, 'Анхаарал хандуулсанд баярлалаа. Асуултад хариулахад бэлэн байна.')
order.append(s)

# ── Нөөц слайдууд (асуултад) ───────────────────────────────────────────────────────────────────────────


def backup_from(slide, title):
    """Загварын слайдыг нөөц болгоно: хэсгийн шошго «НӨӨЦ», гарчиг «Нөөц слайд: ...»."""
    heading(slide, BACKUP, f'Нөөц слайд: {title}')
    order.append(slide)
    return slide


def backup_wide(title, note):
    slide = duplicate(WIDE_LAYOUT, WIDE)
    heading(slide, BACKUP, f'Нөөц слайд: {title}')
    notes(slide, note)
    order.append(slide)
    return slide


s = backup_from(S[8], 'Системийн архитектур')
picture_in(s, shape(s, 4), 'architecture.png')
set_text(s, 7, 'Давхаргат клиент–сервер, REST API', height=Cm(1.9))
set_text(s, 10, 'Нэг API-г вэб, утас хоёулаа ашиглана; давхарга бүр тусдаа тестлэгдэнэ.', height=Cm(4.4))
notes(s, 'Backend NestJS, давхаргат: хамгаалалт (JWT, эрх), үйлчилгээ, өгөгдөл. Docker Compose-оор, HTTPS-ээр.')

s = backup_from(S[13], 'Тестлэлт')
set_text(s, 5, num(TOTAL))
set_text(s, 6, 'Автомат тест')
set_text(s, 8, '100%')
set_text(s, 11, f'{FACTS["coverage"]}%')
set_text(s, 12, 'Code coverage (backend)')
fill_table(shape(s, 13), [
    ['Тестийн төрөл', 'Хэрэгсэл', 'Кейсийн тоо', 'Үр дүн'],
    ['Unit (backend, вэб, утас)', 'Jest, Vitest, flutter_test', num(FACTS['tests']['unit']), 'Бүгд давсан'],
    ['Integration (use case)', 'Jest + PostgreSQL', num(FACTS['tests']['uc']), 'Бүгд давсан'],
    ['System (e2e)', 'Playwright, Chromium', num(FACTS['tests']['e2e']), 'Бүгд давсан'],
    ['Хэрэглэгчийн (UAT)', 'SUS асуулга', '—', 'Хийгдээгүй'],
])
notes(s, f'2026.12.25-ны бүтэн ажиллагаагаар {num(TOTAL)} автомат тест давсан; тест {FACTS["bugs"]} алдааг '
         'хэрэглэгчид хүрэхээс өмнө илрүүлсэн. Coverage: backend use-case тестээр statement 78%. SUS хийгдээгүй.')

s = backup_from(S[14], 'Зорилтын биелэлт')
fill_table(shape(s, 4), [
    ['№', 'Зорилтын бүлэг', 'Хүрсэн үр дүн (дипломын 9 зорилтыг 6 бүлгээр)', 'Биелэлт'],
    ['1', 'Онол, хэмжүүр', 'Lean, 5S, PDCA судалж K1–K7 тодорхойлсон', 'Биелсэн'],
    ['2', 'Судалгаа', 'Таван систем харьцуулсан; асуулга бэлэн, хариу цуглаагүй', 'Хэсэгчлэн'],
    ['3', 'Шаардлага, зохиомж', f'{FACTS["fr"]} FR, {FACTS["nfr"]} NFR, {FACTS["uc"]} use case, UML, '
                                f'{FACTS["tables"]} хүснэгт', 'Биелсэн'],
    ['4', 'Хөгжүүлэлт, тест', f'API, вэб, утас; {num(TOTAL)} тест; p95 {FACTS["p95_ms"]} мс', 'Биелсэн'],
    ['5', 'Туршилт, SUS', 'Туршилтын байгууллагад хараахан нэвтрээгүй', 'Хийгдээгүй'],
    ['6', 'Эдийн засаг', 'NPV 98.5 сая ₮, нөхөх хугацаа ≈ 9.5 сар (таамаглал)', 'Хэсэгчлэн'],
], row_height=Cm(0.95), widths=[1.2, 6.0, 17.0, 5.1])
for sid, top in ((5, 13.0), (6, 13.57), (7, 14.7)):
    shape(s, sid).top = Cm(top)
set_text(s, 7, 'SUS асуулга системд бэлэн; туршилт хийгдээгүй тул оноо хэмжигдээгүй — тоо зохиож бичээгүй.',
         height=Cm(0.9))
notes(s, 'Дипломын есөн зорилтыг зургаан бүлгээр харуулав: гурав нь бүрэн, хоёр нь хэсэгчлэн биелсэн, туршилт ба SUS хийгдээгүй.')

s = backup_from(S[16], 'Цаашдын хөгжүүлэлт')
set_text(s, 6, 'Туршилтын байгууллагад нэвтрүүлж K1–K7 хэмжих', 'iOS хувилбар, апп дэлгүүрт нийтлэх',
         'AI-аар тайлангийн дүн шинжилгээ өргөжүүлэх', 'Kanban, SMED зэрэг бусад lean хэрэгсэл', height=Cm(8.0))
set_text(s, 9, 'K1–K6-ийн «өмнө–дараа» хэмжилт', 'SUS оноо (K7)', 'Хэрэглэгчийн асуулгын хариу',
         'Эдийн засгийн бодит хэмнэлт', height=Cm(8.0))
notes(s, 'Бодит байгууллагад туршилт хийгдээгүй тул бүтээмжийн өөрчлөлт, SUS, хэмнэлт хэмжигдээгүй.')

s = backup_wide('Гүйцэтгэлийн хэмжилт',
                f'50 хэрэглэгч, 10 000 бүртгэлтэй сан дээр зургаан endpoint тус бүр 200 удаа: хамгийн удаан p95 '
                f'{FACTS["p95_ms"]} мс, NFR-06-ийн 2 000 мс босгоос арав дахин хурдан. Сарын тайлан кэшээр 9 дахин '
                'хурдассан.')
box = shape(s, 4)
half = int((box.width - Cm(0.6)) / 2)
picture_in(s, box, 'bench_p95.png', keep_box=True)
picture_in(s, box, 'bench_before_after.png', keep_box=True)
for pic, x in zip(list(s.shapes)[-2:], (box.left, box.left + half + Cm(0.6))):
    ratio = pic.height / pic.width
    pic.width, pic.left = half, x
    pic.height = min(int(half * ratio), box.height)
    pic.top = box.top + (box.height - pic.height) // 2
remove(box)

s = backup_wide('Тестээр олдож засагдсан алдаа',
                f'Тест {FACTS["bugs"]} жинхэнэ алдааг хэрэглэгчид хүрэхээс өмнө олсон; хоёр нь аюулгүй байдлын.')
remove(shape(s, 4))
frame = clone_table(s, TABLE_WIDE, Cm(2.28), Cm(5.24), Cm(29.3))
fill_table(frame, [
    ['Алдаа', 'Хэрхэн олдсон', 'Засвар'],
    ['Сарын тайлан p95 1.75 с (NFR-06-д ойр)', 'Гүйцэтгэлийн хэмжилт', 'Кэш → 9 дахин хурдан'],
    ['Хариу тасарсан бүртгэл утсанд алдагдана', 'Outbox тест', 'Idempotency-Key + outbox'],
    ['Хариу тасарсан санаа, аудит 2 удаа бичигдэнэ', 'Сүлжээ тасалдлын тест', 'Анхны илгээлтээс түлхүүр'],
    ['Шалны зурагтай төлөвлөгөө хадгалахад 500', 'HTTP тест (300 кБ)', '10 МБ хязгаар, 413'],
    ['Аудитын сануулга өөр байгууллагад очиж болно', 'Товлогчийн тест', 'Байгууллагаар шүүв'],
    ['Хүсэлтийг шалгалтгүй илгээж болно', 'Маршрутын тест', 'Зөвхөн шалгадаг үйлчилгээ'],
    ['Утасны профайлд утасны дугаар устах', 'Утасны live тест', 'Серверийн талбарын нэрээр'],
], row_height=Cm(1.3), widths=[12.3, 8.0, 9.0])
stretch(frame, Cm(29.3))

s = backup_wide('Эдийн засгийн үр ашиг (таамаглал)',
                'Хэмнэгдэх ажлын цагийн таамаглалд суурилсан урьдчилсан тооцоо; бодит хэмнэлтийг туршилтын '
                'ажиллагаанд хэмжинэ.')
remove(shape(s, 4))
frame = clone_table(s, TABLE_WIDE, Cm(2.28), Cm(5.24), Cm(29.3))
fill_table(frame, [
    ['Үзүүлэлт', 'Үр дүн', 'Тооцооны үндэс'],
    ['Анхны хөрөнгө оруулалт', '24.0 сая ₮', 'Хөгжүүлэлт, сервер, суулгалт'],
    ['Жилийн цэвэр мөнгөн урсгал', '34.0 сая ₮', '3 408 цаг/жил × 12 000 ₮ − 6.9 сая ₮ зардал'],
    ['NPV (5 жил, r = 12%)', '98.5 сая ₮', 'Хорогдлын хувь 12%'],
    ['Нөхөх хугацаа', '≈ 9.5 сар', '24.0 / 34.0 × 12'],
    ['Нийт бүтээмж (TP)', '5.93', 'Нэг төгрөгийн зардалд'],
], row_height=Cm(1.3), widths=[9.0, 6.0, 14.3])
stretch(frame, Cm(29.3))

s = backup_wide('Чанарын үнэлгээ (ISO/IEC 25010)',
                'Долоон шинж чанараас дөрөв нь бүрэн хэмжигдсэн; үлдсэн гурав нь бодит хэрэглэгч, төхөөрөмж '
                'шаардана.')
remove(shape(s, 4))
frame = clone_table(s, TABLE_TEST, Cm(2.28), Cm(5.24), Cm(29.3))
fill_table(frame, [
    ['Шинж чанар', 'Юугаар шалгасан', 'Үр дүн', 'Төлөв'],
    ['Үйл ажиллагааны тохирол', f'{FACTS["uc"]} use case-ийн хүлээн авах тест', f'{FACTS["uc"]} / {FACTS["uc"]}',
     'Биелсэн'],
    ['Гүйцэтгэлийн үр ашиг', '6 endpoint, 10 000 бүртгэл', f'p95 {FACTS["p95_ms"]} мс < 2 000', 'Биелсэн'],
    ['Аюулгүй байдал', 'Эрхийн матриц, сэргээлтийн халдлага', '16 / 16 · 13 / 13', 'Биелсэн'],
    ['Засвар үйлчилгээ', 'Тестийн тоо, lint', f'{num(TOTAL)} тест · lint цэвэр', 'Биелсэн'],
    ['Найдвартай байдал', 'Outbox, сүлжээ тасалдал, эмулятор', '17 / 17 · 4 / 4', 'Хэсэгчлэн'],
    ['Нийцтэй байдал', 'Chromium e2e, Android эмулятор', 'Бодит утас хэмжээгүй', 'Хэсэгчлэн'],
    ['Ашиглахад хялбар', 'SUS асуулга, axe, WCAG 2.1', 'Оноо хэмжээгүй', 'Хэсэгчлэн'],
], row_height=Cm(1.2), widths=[7.0, 10.0, 7.3, 5.0])

s = backup_wide('Сүлжээгүй горим, давхар бичилт',
                'Утас сүлжээгүй үед бичилтээ outbox-д хадгалж дарааллаар илгээнэ; Idempotency-Key хариу нь '
                'тасарсан хүсэлтийг нэг л удаа хадгална.')
picture_in(s, shape(s, 4), 'idempotency.png')

s = backup_wide('Сарын тайлан, K1–K6 (вэб)', 'Сарын тайлан K1–K6-г бүртгэлээс автоматаар тооцно. Зураг демо '
                'сангийн зохиомол өгөгдөлтэй; туршилтын байгууллагын бодит утга биш.')
picture_in(s, shape(s, 4), 'ui_report.png')

# Агуулгад оролгүй үлдсэн загварын слайдууд (агуулга, үндэслэл, арга зүй, шаардлага, кодын слайд) хасагдана:
# үндэслэл 1-р слайдад, арга зүй ба шаардлага дипломын 1–2-р бүлэгт.
wanted = [slide.slide_id for slide in order]  # id-г жагсаалтыг өөрчлөхөөс өмнө авна
id_list = prs.slides._sldIdLst
by_id = {element.id: element for element in id_list}
for element in list(id_list):
    if element.id not in wanted:
        prs.part.drop_rel(element.rId)
    id_list.remove(element)
for slide_id in wanted:
    id_list.append(by_id[slide_id])

# Хөл хэсгийн дугаар: нүүрийг тоолохгүй, 1–16 нь сургуулийн дараалал.
for index, slide in enumerate(prs.slides):
    if index == 0:
        continue
    for item in slide.shapes:
        if item.has_text_frame and item.text_frame.text.strip().isdigit() and item.top > Cm(16.5):
            lines(item, [str(index)])
            item.width = Cm(1.0)
            item.left = Cm(31.61) - item.width

os.makedirs(os.path.dirname(OUT), exist_ok=True)
prs.save(OUT)
print(OUT, len(prs.slides), 'slides')
