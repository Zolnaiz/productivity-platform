# -*- coding: utf-8 -*-
"""Урьдчилсан хамгаалалтын илтгэл тэнхимийн албан ёсны загвар дээр: python scripts/build_slides_tpl.py

Тэнхимээс өгсөн «Диплом-илтгэлийн-загвар.pptx» (templates/MUST_diplom_iltgel_zagvar.pptx)-ийн 19 слайдыг
дарааллаар нь бөглөнө: загварын текст, хүснэгт, өнгө, фонт хэвээрээ; зөвхөн «[...]» гэсэн оронд манай
агуулга орж, тасархай хүрээтэй «зураг энд» хайрцагт дипломын зургууд (latex/Figures) байрлана. Асуултад
бэлтгэсэн нөөц слайдуудыг загварын 19-р слайдыг хуулж нэмнэ.

Тоо бүр дипломын бичвэртэй ижил (FACTS; тест 2026.12.13-ны бүтэн ажиллагаа, 3-р бүлэг). Бичвэр өөрчлөгдвөл
FACTS-ийг хамт засна. Туршилтын ажиллагаа, SUS оноо хэмжигдээгүйг нуулгүй бичнэ.

Гаралт: output/Urdchilsan_hamgaalalt_iltgel_old.pptx (өмнөх хувилбар)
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
# Өмнөх (18 слайд) хувилбар; одоогийн илтгэлийг build_slides_16.py үүсгэнэ.
OUT = os.path.join(HERE, 'output', 'Urdchilsan_hamgaalalt_iltgel_old.pptx')

AUTHOR = 'Б.Билгүүн'
FACTS = {
    'tests': {'unit': 1407 + 1412 + 190, 'uc': 137, 'e2e': 40},  # backend + вэб + утас; use-case; Playwright
    'fr': 22, 'nfr': 10, 'uc': 22, 'tables': 44, 'migrations': 73, 'bugs': 15, 'p95_ms': 197,
    # backend/coverage-uc/coverage-final.json (use-case suite, 2026.12.10): statement 78.3%, функц 72.1%,
    # салаа 59.4%. Вэб, утасны coverage хэмжээгүй тул зөвхөн backend-ийнхийг нэрлэж харуулна.
    'coverage': 78,
}
TOTAL = sum(FACTS['tests'].values())
BORDER = RGBColor(0xD9, 0xDE, 0xE6)  # зургийн нимгэн хүрээ: загварын картын хүрээтэй ойролцоо


def num(value):
    return f'{value:,}'.replace(',', ' ')


# ── Загварын shape-уудыг өөрчлөх туслахууд ────────────────────────────────────────────────────────────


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
            clone = copy.deepcopy(runs[-1]._r)
            paragraph._p.append(clone)
            paragraph.runs[-1].text = part
    for extra in paragraph.runs[len(parts):]:
        extra._r.getparent().remove(extra._r)


def lines(target, items, height=None):
    """Текст хайрцгийг мөрүүдээр бөглөнө. Мөр бүр загварын харгалзах догол мөрийн хэлбэртэй; илүү мөр
    сүүлийн догол мөрийг давтана. Мөр нь str эсвэл run-уудын жагсаалт (жишээ нь тод шошго + энгийн текст)."""
    frame = target.text_frame
    body = frame._txBody
    while len(frame.paragraphs) < len(items):
        body.append(copy.deepcopy(frame.paragraphs[-1]._p))
    while len(frame.paragraphs) > len(items):
        body.remove(frame.paragraphs[-1]._p)
    for paragraph, item in zip(frame.paragraphs, items):
        put_runs(paragraph, [item] if isinstance(item, str) else item)
    if height is not None:
        target.height = height


def set_text(slide, shape_id, *items, height=None):
    lines(shape(slide, shape_id), list(items), height)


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
    """Загварын хүснэгтийг мөрүүдээр бөглөнө. Мөр нэмэхдээ загварын 1, 2-р өгөгдлийн мөрийг ээлжлэн хуулж
    судал өнгийг хадгална; илүү мөрийг хасна. Нүд бүр загварын фонтоо хадгална. `widths` нь баганын жин:
    хүснэгтийн нийт өргөн загварынхаараа үлдэж, багануудад жингийн харьцаагаар хуваагдана."""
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
    """Илтгэгчийн тэмдэглэл. Хуулсан нөөц слайдын тэмдэглэлийн хуудас хоосон үүсдэг тул загварын
    тэмдэглэлийн хайрцгийг (NOTES_BODY) хуулж нэмнэ."""
    page = slide.notes_slide
    if page.notes_text_frame is None and NOTES_BODY is not None:
        page.shapes._spTree.append(copy.deepcopy(NOTES_BODY))  # загварын тэмдэглэлийн хайрцгийг хуулна
    frame = page.notes_text_frame
    if frame is not None:
        frame.text = text


def duplicate(prs, layout, elements):
    """Загварын нөөц слайдыг (зөвхөн текст, хайрцаг) шинэ слайд болгон хуулна. `elements` нь эх слайдыг
    засахаас өмнө авсан хуулбар, тиймээс эх нь өөрчлөгдсөн ч шинэ слайд загварын хэвээр гарна."""
    slide = prs.slides.add_slide(layout)
    for item in list(slide.shapes):
        remove(item)
    tree = slide.shapes._spTree
    for element in elements:
        tree.insert_element_before(copy.deepcopy(element), 'p:extLst')
    return slide


def clone_table(slide, source_frame, left, top, width):
    """Загварын хэлбэртэй хүснэгтийг өөр слайдад хуулна (нөөц слайдад шинэ хүснэгт зурахгүйн тулд)."""
    element = copy.deepcopy(source_frame._element)
    slide.shapes._spTree.insert_element_before(element, 'p:extLst')
    frame = slide.shapes[-1]
    frame.left, frame.top, frame.width = left, top, width
    return frame


def stretch(frame, width):
    """Хуулсан хүснэгтийн багануудыг харьцааг нь хадгалан `width` өргөнд тэлнэ (загварын хүснэгт нарийн)."""
    columns = list(frame.table.columns)
    total = sum(column.width for column in columns)
    for column in columns:
        column.width = int(column.width * width / total)
    frame.width = width


def replace_everywhere(prs, old, new):
    for slide in prs.slides:
        for item in slide.shapes:
            if item.has_text_frame:
                for paragraph in item.text_frame.paragraphs:
                    for run in paragraph.runs:
                        if old in run.text:
                            run.text = run.text.replace(old, new)


# ── Слайдууд ─────────────────────────────────────────────────────────────────────────────────────────

prs = Presentation(TEMPLATE)
S = list(prs.slides)
# Нөөц слайдын тэмдэглэлийн хуудас body placeholder-гүй үүсдэг тул загварын слайдынхыг хуулж ашиглана.
NOTES_BODY = next((copy.deepcopy(item._element) for item in S[0].notes_slide.placeholders
                   if item.placeholder_format.type == 2), None)  # 2 = BODY
replace_everywhere(prs, '[Овог Нэр]', AUTHOR)  # хөл хэсэг бүр

# 1. Нүүр
s = S[0]
set_text(s, 6, 'Байгууллагын бүтээмжийг дэмжих платформ хөгжүүлэлт')
set_text(s, 7, 'Development of a Platform to Support Organizational Productivity')
shape(s, 7).top = Cm(11.35)  # монгол гарчиг хоёр мөрт тул англи гарчгийг доош нь
set_text(s, 10, AUTHOR, 'B190910014')
set_text(s, 12, 'Доктор (Ph.D), дэд профессор', 'Г.Ганчимэг')
shape(s, 11).width = shape(s, 12).width = Cm(9.4)
set_text(s, 14, 'Улаанбаатар', '2026 оны 12 сар')  # тэнхимийн загварын дагуу
for sid in (13, 14):
    shape(s, sid).left = Cm(19.6)
notes(s, 'Сайн байна уу. Би Программ хангамжийн инженерчлэлийн оюутан Б.Билгүүн. «Байгууллагын бүтээмжийг '
         'дэмжих платформ хөгжүүлэлт» сэдэвт дипломын ажлаа танилцуулна. Удирдагч багш маань доктор (Ph.D), '
         'дэд профессор Г.Ганчимэг.')

# 2. Агуулга — загварын зургаан хэсэг дипломын бүлгүүдтэй тохирно; текст хэвээр.
notes(S[1], 'Илтгэл зургаан хэсэгтэй: танилцуулга, судалгаа, шинжилгээ ба зохиомж, хэрэгжүүлэлт, туршилт ба '
            'үр дүн, дүгнэлт. Илтгэлийн дараа системийг амьдаар үзүүлнэ.')

# 3. Сэдвийн үндэслэл
s = S[2]
set_text(s, 6, '5S, lean нэвтрүүлсэн байгууллагад шалгах хуудас цаасаар хөтлөгдөж, илэрсэн дутагдал '
               'хариуцагчгүй үлддэг. Ажлын явц хурал дээр л илэрч, сарын тайланг гараар нэгтгэдэг; мэдээлэл '
               'цаас, хүснэгт, чатад тарамдаж шийдвэрт ашиглагддаггүй.', height=Cm(4.4))
set_text(s, 9, '5S, lean хэрэглэдэг байгууллагын менежер, ажилтан',
         height=Cm(2.0))
shape(s, 4).height = Cm(6.6)  # асуудлын карт богиноссон зайд «хэнд хамаатай» карт хоёр мөр багтана
for sid, top in ((7, 12.25), (8, 12.82), (9, 13.95)):
    shape(s, sid).top = Cm(top)
shape(s, 7).height = Cm(3.96)
set_text(s, 11, '0 / 5')
set_text(s, 12, 'Харьцуулсан таван системийн аль нь ч 5S аудит, ажил, тайланг монгол хэлээр, байгууллагын '
                'өөрийн серверт нэгтгэдэггүй', height=Cm(4.6))
shape(s, 13).top = Cm(12.6)
set_text(s, 13, 'Эх сурвалж: дипломын 1-р бүлэг, ижил төстэй системийн судалгаа, 2026', height=Cm(1.4))
notes(s, '5S, lean нэвтрүүлсэн байгууллагад аудит цаасаар хийгдэж, илэрсэн дутагдал засагдсан эсэхийг хэн ч '
         'хянадаггүй, сарын тайланг гараар нэгтгэдэг. Харьцуулсан таван системийн аль нь ч эдгээрийг монгол '
         'хэлээр, өөрийн серверт нэг дор нэгтгэдэггүй.')

# 4. Зорилго ба зорилтууд
s = S[3]
set_text(s, 6, '5S, ажлын удирдлага, тайланг нэгтгэсэн вэб ба гар утасны платформ бүтээх.', height=Cm(0.9))
set_text(s, 8,
         'Lean, 5S, Gemba, PDCA онол; бүтээмжийн хэмжүүр K1–K7',
         'Ижил төстэй таван системийг харьцуулах, хэрэглэгчийн асуулга',
         'Шаардлага, UML, архитектур, өгөгдлийн сан зохиомжлох',
         'API, вэб, гар утсыг хөгжүүлж автомат тестээр батлах',
         'Туршилтын байгууллагад ажиллуулж SUS-ээр үнэлэх',
         'Эдийн засгийн үр ашгийг тооцох', height=Cm(6.0))
set_text(s, 11, 'Хамарна: 5S аудит, улаан шошго, ажил, өдөр/долоо хоног/сарын тайлан, Gemba, санаа; вэб ба '
                'Android.', 'Хамрахгүй: санхүү, цалин, хүний нөөцийн бүрэн систем.', height=Cm(5.2))
notes(s, 'Зорилго: 5S, ажлын удирдлага, тайланг нэг дор нэгтгэсэн платформ. Зургаан зорилтын тав нь биелсэн; '
         'туршилтын байгууллагад нэвтрүүлж SUS-ээр үнэлэх нь дараагийн алхам.')

# 5. Ижил төстэй системүүдийн харьцуулалт
s = S[4]
fill_table(shape(s, 4), [
    ['Шалгуур', 'SafetyCulture', 'Weekdone', 'KaiNexus', 'Миний шийдэл'],
    ['Үндсэн боломж', 'Аудит, чеклист', 'OKR, тайлан', 'Kaizen санаа', 'Аудит, ажил, санаа, тайлан'],
    ['Платформ', 'Web / Mobile', 'Web / Mobile', 'Web / Mobile', 'Web / Android, офлайн'],
    ['Монгол хэлний дэмжлэг', 'Үгүй', 'Үгүй', 'Үгүй', 'Тийм'],
    ['Үнэ, лиценз', 'Валют, хүн бүрээр', 'Валют, хүн бүрээр', 'Валют, хүн бүрээр', 'Өөрийн сервер, лицензгүй'],
    ['Сул тал', 'Ажил, тайлан сул', '5S аудитгүй', 'Аудит, офлайнгүй', 'Бодитоор туршигдаагүй'],
], row_height=Cm(1.1), widths=[6.6, 5.2, 5.2, 5.2, 7.1])  # нүд бүр нэг мөрт
shape(s, 5).left, shape(s, 5).top, shape(s, 5).width = Cm(2.28), Cm(13.6), Cm(29.32)
set_text(s, 5, ['Ялгаатай тал:', ' 5S аудит, ажлын удирдлага, тайланг монгол хэлээр, өөрийн серверт нэгтгэж, '
                'аудитаас засах ажлыг автоматаар үүсгэдэг шийдэл алга — энэ хоосон зайг систем нөхнө.'])
notes(s, 'Таван системийг судалснаас гурвыг харуулав (Asana, Tervene дипломын 1-р бүлэгт). SafetyCulture '
         'аудитаараа, Weekdone тайлангаараа, KaiNexus сайжруулалтаараа давуу ч нэг ч нь бүгдийг нэг дор, монгол '
         'хэлээр, өөрийн серверт хийдэггүй.')

# 6. Арга зүй ба технологи
s = S[5]
set_text(s, 6, 'Давталттай, өсөн нэмэгдэх (iterative & incremental)', height=Cm(1.7))
shape(s, 7).top = Cm(9.9)
set_text(s, 7, 'Сонгосон шалтгаан: шаардлага туршилтын явцад өөрчлөгдөх тул давталт бүр бүрэн ажиллах хувилбар '
               '(сан, API, вэб, утас, тест) гаргана; өөрчлөлт бүрт бүх тест ажиллана.', height=Cm(5.8))
fill_table(shape(s, 8), [
    ['Давхарга', 'Технологи', 'Сонгосон шалтгаан'],
    ['Frontend', 'React, TypeScript, Vite', 'Бүрэлдэхүүн, төрөлтэй код'],
    ['Backend', 'NestJS, REST, JWT', 'Модуль, тестлэхэд хялбар'],
    ['Гар утас', 'Flutter, outbox', 'Офлайн горим, Android/iOS'],
    ['Өгөгдлийн сан', 'PostgreSQL, TypeORM', 'Харилцаа, JSONB, migration'],
    ['Байршуулалт', 'Docker Compose, nginx', 'Нэг командаар суулгана'],
    ['Хэрэгсэл', 'Git, GitHub Actions', 'Commit бүрт 7 шалгалт (CI)'],
], row_height=Cm(1.0), widths=[4.4, 6.6, 7.9])
notes(s, 'Давталттай, өсөн нэмэгдэх аргачлалаар хөгжүүлсэн. Нэг API-г React вэб, Flutter утас хоёулаа '
         'ашиглана; өгөгдөл PostgreSQL-д. CI нь commit бүрт долоон шалгалт ажиллуулна.')

# 7. Шаардлагын шинжилгээ
s = S[6]
set_text(s, 6,
         'FR-03 Ажилд хариуцагч, хугацаа оноох',
         'FR-07 QR уншуулж 5S аудит хийх',
         'FR-08 Аудитаас засах ажил автоматаар',
         'FR-12 Сарын тайлан автоматаар',
         'FR-18 Сүлжээгүй үед ажиллах',
         'FR-19 Монгол, англи хэл',
         f'… нийт {FACTS["fr"]} функциональ шаардлага', height=Cm(8.8))
set_text(s, 9,
         'Гүйцэтгэл: гол хуудас < 2 секунд',
         'Аюулгүй байдал: JWT, эрх, тусгаарлалт',
         'Ашиглахад хялбар: WCAG 2.1 AA, SUS ≥ 68',
         'Найдвартай байдал: өгөгдөл алдагдахгүй',
         f'… нийт {FACTS["nfr"]} функциональ бус шаардлага', height=Cm(8.8))
notes(s, f'{FACTS["fr"]} функциональ, {FACTS["nfr"]} функциональ бус шаардлага тодорхойлсон; гол нь энд. '
         'Шаардлага бүр use-case, хүлээн авах тесттэй мөрдөгдөнө.')

# 8. Use Case диаграм
s = S[7]
picture_in(s, shape(s, 4), 'usecase_slide.png')
set_text(s, 7, 'Ажилтан, Менежер, Админ, Үзэгч, Систем', height=Cm(1.9))
set_text(s, 10, 'UC-08 5S аудит хийх', 'UC-09 Ажил оноож хянах', 'UC-12 Gemba явалт', 'UC-16 Сарын тайлан',
         height=Cm(4.4))
notes(s, f'{FACTS["uc"]} use-case; бүгд бодит PostgreSQL дээр ажилладаг хүлээн авах тесттэй. Гол нь 5S аудит, '
         'ажил оноох, Gemba, сарын тайлан.')

# 9. Системийн архитектур
s = S[8]
picture_in(s, shape(s, 4), 'architecture.png')
set_text(s, 7, 'Давхаргат клиент–сервер, REST API', height=Cm(1.9))
set_text(s, 10, 'Нэг API-г вэб, утас хоёулаа ашиглана; давхарга бүр тусдаа тестлэгдэнэ.', height=Cm(4.4))
notes(s, 'Backend NestJS, давхаргат: хамгаалалт (JWT, эрх), үйлчилгээ, өгөгдөл. Production орчин Docker '
         'Compose-оор, HTTPS-ээр ажиллана.')

# 10. Өгөгдлийн сангийн зохиомж
s = S[9]
picture_in(s, shape(s, 4), 'er.png')
set_text(s, 7, f'PostgreSQL 16, TypeORM: {FACTS["tables"]} хүснэгт, {FACTS["migrations"]} migration',
         height=Cm(1.9))
set_text(s, 10, 'Organization, User', 'WorkTask, AuditRun', 'FiveSLayout (талбай)', 'MonthlyClose (тайлан)',
         height=Cm(4.4))
notes(s, 'Бүх мөр байгууллагад харьяалагдаж, хүсэлт бүр хэрэглэгчийн байгууллагаар шүүгдэнэ. Эрх дүрд '
         'суурилсан; сервер шалгана.')

# 11. Гол процессын дараалал
s = S[10]
picture_in(s, shape(s, 4), 'seq_audit.png')
set_text(s, 7, '5S аудит → засах ажил (UC-08)', height=Cm(1.9))
set_text(s, 10, 'QR-аар аудит нээнэ', 'Офлайн бол хадгална', 'Сервер оноо тооцно', '<85% бол ажил үүснэ',
         height=Cm(4.6))
notes(s, 'Ажилтан QR-аар талбайн аудитыг нээж бөглөнө. Сүлжээгүй бол утсанд хадгалагдаж, сүлжээ ормогц '
         'илгээгдэнэ. Сервер оноог өөрөө тооцож, босгоос доош бол талбайн хариуцагчид засах ажил оноож '
         'мэдэгдэнэ.')

# 12. Технологийн гол шийдэл: аудитаас засах ажил (audit-records.ts, хялбаршуулсан)
s = S[11]
set_text(s, 5, 'Аудит → засах ажил')
set_text(s, 6, 'Оноог серверт хариултаас тооцож, 85%-иас доош бол талбайн хариуцагчид 7 хоногийн засах ажил '
               'оноож мэдэгдэнэ; дараагийн аудит батална (PDCA).', height=Cm(4.4))
set_text(s, 9, 'Дутагдал бүр хариуцагч, хугацаатай ажил болно.', height=Cm(1.8))
code = [
    '// audit-records.ts (хялбаршуулсан)',
    'const score = scoreFromAnswers(template, run.answers);',
    'if (score >= PASSING_SCORE) return null;   // 85%',
    'const zone = zoneOf(run);                  // аудитын талбай',
    'return raiseTask({',
    '  title: `5S follow-up: ${zone.code} - ${zone.name}`,',
    '  assigneeId: zone.ownerId,                // талбайн хариуцагч',
    '  dueDate: addDays(today, CORRECTIVE_DUE_DAYS), // 7 хоног',
    "  priority: score < URGENT_SCORE ? 'high' : 'medium',",
    "  sourceType: 'audit_run', sourceId: run.id,",
    '});',
]
code_shapes = [shape(s, sid) for sid in (11, 12, 13, 14, 15, 16)]
step = code_shapes[1].top - code_shapes[0].top
while len(code_shapes) < len(code):  # загварын мөрийг хуулж доош нь үргэлжлүүлнэ
    clone = copy.deepcopy(code_shapes[-1]._element)
    s.shapes._spTree.insert_element_before(clone, 'p:extLst')
    added = s.shapes[-1]
    added.top = code_shapes[-1].top + step
    code_shapes.append(added)
for target, line in zip(code_shapes, code):
    lines(target, [line])
notes(s, 'Системийн шинэлэг тал: аудитын оноог клиент биш сервер тооцдог тул хуурамч оноо орохгүй; босгоос '
         'доош бол засах ажил хүнээр биш системээр оноогдоно. Энэ нь K4 (засах ажлын хаалтын хугацаа)-аар '
         'хэмжигдэнэ.')

# 13. Системийн загвар
s = S[12]
for box_id, caption_id, image, caption in (
        (4, 5, 'ui_fives.png', 'Вэб: 5S талбайн зураг, хариуцагч, QR шошго'),
        (6, 7, 'ui_report.png', 'Вэб: сарын тайлан, K1–K6, нотлох жагсаалт'),
        (8, 9, 'mob_audit.png', 'Гар утас: талбайн аудит, сүлжээгүй горим')):
    picture_in(s, shape(s, box_id), image)
    set_text(s, caption_id, caption)
set_text(s, 10, ['Live demo:', ' вэб (менежер) ба Android апп (ажилтан, сүлжээгүй горим) — амьдаар; нөөц видео '
                 'бичлэгтэй'])
notes(s, 'Менежер вэбээс талбай, ажил, сарын тайланг удирдана; ажилтан утаснаас аудит, ажлаа хийнэ. Одоо '
         'амьдаар үзүүлье.')

# 14. Тестлэлт
s = S[13]
set_text(s, 5, num(TOTAL))
set_text(s, 6, 'Автомат тест')
set_text(s, 8, '100%')
set_text(s, 11, f'{FACTS["coverage"]}%')
set_text(s, 12, 'Code coverage (backend)')
fill_table(shape(s, 13), [
    ['Тестийн төрөл', 'Хэрэгсэл', 'Кейсийн тоо', 'Үр дүн'],
    ['Unit (backend, вэб, утас)', 'Jest, Vitest, flutter_test', num(FACTS['tests']['unit']), 'Бүгд давсан'],
    ['Integration (use-case)', 'Jest + PostgreSQL', num(FACTS['tests']['uc']), 'Бүгд давсан'],
    ['System (e2e)', 'Playwright, Chromium', num(FACTS['tests']['e2e']), 'Бүгд давсан'],
    ['Хэрэглэгчийн (UAT)', 'SUS асуулга', '—', 'Туршилтын ажиллагаанд'],
])
notes(s, f'2026.12.13-ны бүтэн ажиллагаагаар {num(TOTAL)} автомат тест давсан. Тест {FACTS["bugs"]} жинхэнэ '
         'алдааг хэрэглэгчид хүрэхээс өмнө илрүүлсэн. Code coverage: backend-ийн use-case тестээр 12.10-нд '
         'хэмжсэнээр statement 78%, функц 72%, салаа 59%; вэб, утасны coverage хэмжээгүй. '
         f'{FACTS["uc"]} use-case бүгд хүлээн авах тестээ давсан. Хэрэглэгчийн хүлээн авах үнэлгээ (SUS) '
         'туршилтын ажиллагаанд хийгдэнэ.')

# 15. Зорилтын биелэлт
s = S[14]
fill_table(shape(s, 4), [
    ['№', 'Зорилт', 'Хүрсэн үр дүн', 'Биелэлт'],
    ['1', 'Онол, хэмжүүр', 'Lean, 5S, PDCA судалж K1–K7 тодорхойлсон', 'Биелсэн'],
    ['2', 'Судалгаа', 'Таван систем харьцуулсан; асуулга бэлэн, хариу цуглаагүй', 'Хэсэгчлэн'],
    ['3', 'Шаардлага, зохиомж', f'{FACTS["fr"]} FR, {FACTS["nfr"]} NFR, {FACTS["uc"]} use-case, UML, '
                                f'{FACTS["tables"]} хүснэгт', 'Биелсэн'],
    ['4', 'Хөгжүүлэлт, тест', f'API, вэб, утас; {num(TOTAL)} тест; p95 {FACTS["p95_ms"]} мс', 'Биелсэн'],
    ['5', 'Туршилт, SUS', 'Туршилтын байгууллагад хараахан нэвтрээгүй', 'Хийгдээгүй'],
    ['6', 'Эдийн засаг', 'NPV 98.5 сая ₮, нөхөх хугацаа ≈ 9.5 сар (таамаглал)', 'Хэсэгчлэн'],
], row_height=Cm(0.95), widths=[1.2, 6.0, 17.0, 5.1])
for sid, top in ((5, 13.0), (6, 13.57), (7, 14.7)):  # загварын картыг хүснэгтийн доор, зай хэвээр
    shape(s, sid).top = Cm(top)
set_text(s, 7, 'SUS асуулга системд бэлэн; туршилт хийгдээгүй тул оноо хэмжигдээгүй — тоо зохиож бичээгүй.',
         height=Cm(0.9))
notes(s, 'Зургаан зорилтын гурав бүрэн, хоёр хэсэгчлэн биелсэн. Туршилтын ажиллагаа, SUS үнэлгээ хийгдээгүйг '
         'шударгаар хэлье: хэмжих хэрэгсэл системд бэлэн.')

# 16. Дүгнэлт
s = S[15]
for sid in (4, 7, 10):
    shape(s, sid).height = Cm(3.9)  # хоёр мөрт үр дүн багтана
for sid, top in ((13, 9.75), (14, 10.32), (15, 11.45)):
    shape(s, sid).top = Cm(top)
shape(s, 13).height = Cm(3.7)  # ач холбогдол хоёр мөрт
set_text(s, 6, '5S, ажил, тайлан нэг платформд', height=Cm(1.8))
set_text(s, 9, 'Аудит → засах ажил автоматаар', height=Cm(1.8))
set_text(s, 12, f'{num(TOTAL)} автомат тест; {FACTS["uc"]}/{FACTS["uc"]} use-case; p95 {FACTS["p95_ms"]} мс',
         height=Cm(1.8))
set_text(s, 15, 'Практик: 5S-ийн дутагдлыг хариуцагчтай ажил болгож, тайланг автоматжуулна; монгол хэлээр, '
                'өөрийн серверт. Онол: lean-ийн K1–K7 үзүүлэлтийг бүртгэлээс автоматаар тооцох загвар.',
         height=Cm(1.9))
notes(s, 'Дипломын ажлаар 5S аудит, ажлын удирдлага, тайланг нэгтгэсэн платформыг зохион бүтээж '
         'хэрэгжүүлэв. Систем production орчинд ажиллаж байгаа; дараагийн алхам нь туршилтын байгууллага.')

# 17. Цаашдын хөгжүүлэлт
s = S[16]
set_text(s, 6, 'Туршилтын байгууллагад нэвтрүүлж K1–K7 хэмжих', 'iOS хувилбар, апп дэлгүүрт нийтлэх',
         'AI-аар тайлангийн дүн шинжилгээ өргөжүүлэх', 'Kanban, SMED зэрэг бусад lean хэрэгсэл', height=Cm(8.0))
set_text(s, 9, 'K1–K6-ийн «өмнө–дараа» хэмжилт', 'SUS оноо (K7)', 'Хэрэглэгчийн асуулгын хариу',
         'Эдийн засгийн бодит хэмнэлт', height=Cm(8.0))
notes(s, 'Систем бэлэн ч бодит байгууллагад туршилт хийгдээгүй тул бүтээмжийн бодит өөрчлөлт, SUS оноо, '
         'хэмнэлт хэмжигдээгүй. Хэмжих хэрэгсэл бүгд системд бэлэн.')

# 18. Баярлалаа — хувийн и-мэйл тавихгүй; репо ба демо.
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

# 19+. Нөөц слайдууд: асуултад бэлтгэсэн. Загварын 19-р слайдыг хуулж ашиглана.
backup = S[18]
pristine = [copy.deepcopy(item._element) for item in backup.shapes]  # засахаас өмнөх хэв


def backup_slide(title, note):
    slide = duplicate(prs, backup.slide_layout, pristine)
    set_text(slide, 3, f'Нөөц слайд: {title}')
    notes(slide, note)
    return slide


set_text(backup, 3, 'Нөөц слайд: Гүйцэтгэлийн хэмжилт')
box = shape(backup, 4)
half = int((box.width - Cm(0.6)) / 2)
picture_in(backup, box, 'bench_p95.png', keep_box=True)
picture_in(backup, box, 'bench_before_after.png', keep_box=True)
for pic, x in zip(list(backup.shapes)[-2:], (box.left, box.left + half + Cm(0.6))):
    ratio = pic.height / pic.width
    pic.width, pic.left = half, x
    pic.height = min(int(half * ratio), box.height)
    pic.top = box.top + (box.height - pic.height) // 2
remove(box)
notes(backup, f'50 хэрэглэгч, 10 000 бүртгэлтэй сан дээр зургаан гол endpoint тус бүр 200 удаа: хамгийн удаан '
              f'p95 {FACTS["p95_ms"]} мс, NFR-06-ийн 2 000 мс босгоос арав дахин хурдан. Сарын тайлан кэшээр 9 '
              'дахин хурдассан.')

s = backup_slide('Тестээр олдож засагдсан алдаа',
                 f'Тест {FACTS["bugs"]} жинхэнэ алдааг хэрэглэгчид хүрэхээс өмнө олсон; хоёр нь аюулгүй байдлын.')
remove(shape(s, 4))
frame = clone_table(s, shape(S[5], 8), Cm(2.28), Cm(5.24), Cm(29.3))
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

s = backup_slide('Эдийн засгийн үр ашиг',
                 'Хэмнэгдэх ажлын цагийн таамаглалд суурилсан урьдчилсан тооцоо; бодит хэмнэлтийг туршилтын '
                 'ажиллагаанд хэмжинэ.')
remove(shape(s, 4))
frame = clone_table(s, shape(S[5], 8), Cm(2.28), Cm(5.24), Cm(29.3))
fill_table(frame, [
    ['Үзүүлэлт', 'Үр дүн', 'Тооцооны үндэс'],
    ['Анхны хөрөнгө оруулалт', '24.0 сая ₮', 'Хөгжүүлэлт, сервер, суулгалт'],
    ['Жилийн цэвэр мөнгөн урсгал', '34.0 сая ₮', '3 408 цаг/жил × 12 000 ₮ − 6.9 сая ₮ зардал'],
    ['NPV (5 жил, r = 12%)', '98.5 сая ₮', 'Хорогдлын хувь 12%'],
    ['Нөхөх хугацаа', '≈ 9.5 сар', '24.0 / 34.0 × 12'],
    ['Нийт бүтээмж (TP)', '5.93', 'Нэг төгрөгийн зардалд'],
], row_height=Cm(1.3), widths=[9.0, 6.0, 14.3])
stretch(frame, Cm(29.3))

s = backup_slide('Чанарын үнэлгээ (ISO/IEC 25010)',
                 'Долоон шинж чанараас дөрөв нь бүрэн хэмжигдсэн; үлдсэн гурав нь бодит хэрэглэгч, төхөөрөмж '
                 'шаардана.')
remove(shape(s, 4))
frame = clone_table(s, shape(S[13], 13), Cm(2.28), Cm(5.24), Cm(29.3))
fill_table(frame, [
    ['Шинж чанар', 'Юугаар шалгасан', 'Үр дүн', 'Төлөв'],
    ['Үйл ажиллагааны тохирол', f'{FACTS["uc"]} use-case-ийн хүлээн авах тест', f'{FACTS["uc"]} / {FACTS["uc"]}',
     'Биелсэн'],
    ['Гүйцэтгэлийн үр ашиг', '6 endpoint, 10 000 бүртгэл', f'p95 {FACTS["p95_ms"]} мс < 2 000', 'Биелсэн'],
    ['Аюулгүй байдал', 'Эрхийн матриц, сэргээлтийн халдлага', '16 / 16 · 13 / 13', 'Биелсэн'],
    ['Засвар үйлчилгээ', 'Тестийн тоо, lint', f'{num(TOTAL)} тест · lint цэвэр', 'Биелсэн'],
    ['Найдвартай байдал', 'Outbox, сүлжээ тасалдал, эмулятор', '17 / 17 · 4 / 4', 'Хэсэгчлэн'],
    ['Нийцтэй байдал', 'Chromium e2e, Android эмулятор', 'Бодит утас хэмжээгүй', 'Хэсэгчлэн'],
    ['Ашиглахад хялбар', 'SUS асуулга, axe, WCAG 2.1', 'Оноо хэмжээгүй', 'Хэсэгчлэн'],
], row_height=Cm(1.2), widths=[7.0, 10.0, 7.3, 5.0])

s = backup_slide('Сүлжээгүй горим, давхар бичилт',
                 'Утас сүлжээгүй үед бичилтээ outbox-д хадгалж дарааллаар илгээнэ; Idempotency-Key хариу нь '
                 'тасарсан хүсэлтийг нэг л удаа хадгална.')
picture_in(s, shape(s, 4), 'idempotency.png')

# Бүрэн шаардлагын жагсаалт (загварын 7-р слайдын тэмдэглэлд «бүрэн жагсаалтыг нөөц слайдад»). Мөр бүр дипломын
# Хүснэгт table:trace-ийн товч нэр, use-case, төлөвтэй ижил; «Туршилт» багана бүгд «—» (хийгдээгүй).
TRACE = [
    ('FR-01', 'Нэвтрэх, эрхийн хүрээ', 'UC-07'), ('FR-02', 'Урилга, эрх олгох', 'UC-17'),
    ('FR-03', 'Ажил үүсгэх, оноох', 'UC-09, 10'), ('FR-04', 'Ажлыг ач холбогдлоор харах', 'UC-01'),
    ('FR-05', 'Оноолт ба өглөөний мэдэгдэл', 'UC-09, 22'), ('FR-06', '5S талбай, бүс, стандарт', 'UC-19, 22'),
    ('FR-07', 'QR-ээр аудит хийх', 'UC-08, 20'), ('FR-08', 'Аудитаас засах ажил', 'UC-08, 14'),
    ('FR-09', 'Улаан шошго, зураг', 'UC-05'), ('FR-10', 'Өдрийн бүртгэл', 'UC-02'),
    ('FR-11', 'Долоо хоногийн тайлан, сануулга', 'UC-03'),
    ('FR-12', 'Сарын тайлан, хаалт, архив', 'UC-04, 16, 22'), ('FR-13', 'Хагас жил, жилийн тайлан', 'UC-15'),
    ('FR-14', 'AI тойм бичвэр', 'UC-16'), ('FR-15', 'Өглөөний хурлын самбар', 'UC-11'),
    ('FR-16', 'Gemba явалт', 'UC-12'), ('FR-17', 'Сайжруулалтын санаа', 'UC-06, 13'),
    ('FR-18', 'Сүлжээгүй горим', 'UC-02, 08'), ('FR-19', 'Монгол, англи хэл', 'бүгд'),
    ('FR-20', 'Үйл ажиллагааны түүх, архив', 'UC-21'), ('FR-21', 'Бүртгэл устгах хүсэлт', 'UC-07'),
    ('FR-22', 'KPI самбар (K1–K6)', 'UC-04, 14'),
]
for part, rows in ((1, TRACE[:11]), (2, TRACE[11:])):
    s = backup_slide(f'Функциональ шаардлага ({part}/2)',
                     'Шаардлага бүр use-case, хүлээн авах тесттэй мөрдөгдөнө (дипломын шаардлагын мөрдөх матриц). '
                     'FR-14-ийн AI дуудлагыг хиймэл хариугаар тестэлсэн. Туршилтын байгууллагад хэмжээгүй.')
    remove(shape(s, 4))
    frame = clone_table(s, shape(S[13], 13), Cm(2.28), Cm(5.0), Cm(29.3))
    fill_table(frame, [['Код', 'Шаардлага', 'Use-case', 'Код · Тест']] +
               [[code, name, uc, '✓ · хэсэгчлэн' if code == 'FR-14' else '✓ · ✓']
                for code, name, uc in rows], row_height=Cm(0.92), widths=[3.0, 13.0, 6.0, 7.3])

s = backup_slide('Аюулгүй байдлын арга хэмжээ',
                 'Эрхийг клиент биш сервер шалгана; байгууллага бүрийн өгөгдөл тусгаарлагдана. Use-case тестийн '
                 'татгалзсан урсгалаас гаргасан эрхийн матрицын 16 үйлдэл, нууц үг сэргээлтийн 13 халдлагын '
                 'тохиолдол бүгд давсан. Мэргэжлийн нэвтрэлтийн тест (pentest) хийгээгүй.')
remove(shape(s, 4))
frame = clone_table(s, shape(S[5], 8), Cm(2.28), Cm(5.24), Cm(29.3))
fill_table(frame, [
    ['Арга хэмжээ', 'Хэрэгжүүлэлт', 'Шалгалт'],
    ['Нэвтрэлт', 'JWT; refresh токен HttpOnly, SameSite cookie', 'UC-07 тест'],
    ['Эрх (RBAC)', 'PermissionsGuard: маршрут бүр эрхээ нэрлэнэ', '16 / 16 татгалзалт'],
    ['Байгууллагын тусгаарлалт', 'Хайлт бүр organizationId-аар шүүгдэнэ', 'Хил дээрх тест'],
    ['Нууц үг сэргээх', 'Токены hash, нэг удаа, атомаар хэрэглэнэ', '13 / 13 халдлага'],
    ['Session', 'Нууц үг солиход бусад session дуусна', 'UC-07 тест'],
    ['Тээвэрлэлт', 'Release апп зөвхөн HTTPS', 'Android тохиргоо'],
], row_height=Cm(1.3), widths=[7.0, 13.3, 9.0])
stretch(frame, Cm(29.3))

# Хөл хэсгийн слайдын дугаар: загварт тогтмол бичигдсэн тул хуулсан нөөц слайдууд ч зөв дугаартай болно.
for index, slide in enumerate(prs.slides, 1):
    for item in slide.shapes:
        if item.has_text_frame and item.text_frame.text.strip().isdigit() and item.top > Cm(16.5):
            lines(item, [str(index)])
            item.width = Cm(1.0)
            item.left = Cm(31.61) - item.width

os.makedirs(os.path.dirname(OUT), exist_ok=True)
prs.save(OUT)
print(OUT, len(prs.slides), 'slides')
