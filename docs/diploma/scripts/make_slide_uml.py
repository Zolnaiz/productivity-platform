"""Илтгэлд зориулсан хэвтээ эгнээтэй activity диаграммууд: python scripts/make_slide_uml.py

Дипломын activity диаграммууд (make_uml.py: activity_task, activity_audit, activity_objects) A4 хуудсанд босоо
зурагдсан тул 16:9 слайдад багтаахад үсэг нь 3 pt орчим болж уншигдахгүй. Энд ижил урсгалыг, ижил текстээр
эгнээг хэвтээ (зүүнээс баруун тийш) байрлуулж зурна: слайдын бүтэн өргөнд үсэг ~6 pt болно. Урсгал, нөхцөл,
объект бүр дипломын зурагтай яг ижил байх ёстой тул нэгийг нь засвал нөгөөг нь хамт засна.

Гаралт: latex/Figures/activity_task_slide.png, activity_audit_slide.png, activity_objects_slide.png
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from make_uml import (INK, HEAD, Rectangle, canvas, diamond, end, node, obj, route, save,  # noqa: E402
                      start)

LANE_H = 1.9   # нэг эгнээний өндөр
LABEL_W = 1.45  # эгнээний нэрийн багана
BROWN = '#9a3412'  # объектын урсгал (make_uml.activity_objects-той ижил)


def hlanes(names, width):
    """Дээрээс доош эгнээ; эгнээ бүрийн төвийн y-г буцаана."""
    height = LANE_H * len(names)
    fig, ax = canvas(width, height)
    centres = []
    for i, name in enumerate(names):
        y0 = height - (i + 1) * LANE_H
        ax.add_patch(Rectangle((0, y0), width, LANE_H, fc='white', ec=INK, lw=1))
        ax.add_patch(Rectangle((0, y0), LABEL_W, LANE_H, fc=HEAD, ec=INK, lw=1))
        ax.text(LABEL_W / 2, y0 + LANE_H / 2, name, ha='center', va='center', fontsize=9.5, fontweight='bold')
        centres.append(y0 + LANE_H / 2)
    return fig, ax, centres


def box(ax, x, y, text, w=2.05, h=0.85, **kw):
    node(ax, x, y, text, w=w, h=h, size=8.6, **kw)


def activity_task_slide():
    """Зураг «Ажлын үйл ажиллагааны диаграмм»-ын хэвтээ хувилбар."""
    fig, ax, (ym, ys, ya) = hlanes(['Менежер', 'Систем', 'Ажилтан'], 16.6)
    start(ax, 1.95, ym)
    box(ax, 3.4, ym, 'Ажил үүсгэж,\nхариуцагч, хугацаа\nонооно', h=0.95)
    box(ax, 3.4, ys, 'Эрх шалгаж,\nажлыг хадгална')
    box(ax, 5.75, ys, 'Хариуцагчид\nмэдэгдэл илгээнэ')
    box(ax, 5.75, ya, 'Утас, вэбээс\nажлаа харна')
    box(ax, 8.1, ya, 'Ажлыг гүйцэтгэж,\nтөлөв шинэчилнэ')
    diamond(ax, 10.0, ys, '')
    ax.text(10.0, ys + 0.45, 'Хугацаа хэтэрсэн үү?', ha='center', va='bottom', fontsize=8.2)
    box(ax, 11.9, ys, 'Өглөөний сануулга,\n«хоцорсон» бүлэгт')
    box(ax, 11.9, ya, 'Ажлыг «дууссан»\nболгоно')
    box(ax, 14.25, ys, 'completedAt хадгалж,\nсарын тайланд тусгана', w=2.2)
    box(ax, 14.25, ym, 'Явцын самбар, хурал\nдээр үр дүнг харна', w=2.2)
    end(ax, 16.1, ym)
    route(ax, [(2.1, ym), (2.375, ym)])
    route(ax, [(3.4, ym - 0.475), (3.4, ys + 0.425)])
    route(ax, [(4.425, ys), (4.725, ys)])
    route(ax, [(5.75, ys - 0.425), (5.75, ya + 0.425)])
    route(ax, [(6.775, ya), (7.075, ya)])
    route(ax, [(9.125, ya), (9.3, ya), (9.3, ys), (9.55, ys)])
    route(ax, [(10.45, ys), (10.875, ys)], 'тийм', (10.45, ys + 0.1))
    route(ax, [(10.0, ys - 0.32), (10.0, ya), (10.875, ya)], 'үгүй', (10.05, ya + 0.45))
    route(ax, [(11.9, ys - 0.425), (11.9, ya + 0.425)])
    route(ax, [(12.925, ya), (14.25, ya), (14.25, ys - 0.425)])
    route(ax, [(14.25, ys + 0.425), (14.25, ym - 0.425)])
    route(ax, [(15.35, ym), (15.93, ym)])
    save(fig, 'activity_task_slide.png')


def activity_audit_slide():
    """Зураг «5S аудит ба засах ажлын үйл ажиллагааны диаграмм»-ын хэвтээ хувилбар."""
    fig, ax, (ya, ys, ym) = hlanes(['Ажилтан\n(гар утас)', 'Систем\n(API)', 'Хариуцагч /\nМенежер'], 18.0)
    start(ax, 1.85, ya)
    box(ax, 3.2, ya, 'Талбайн QR\nшошгыг уншуулна')
    box(ax, 5.5, ya, 'Шалгах хуудсыг\nбөглөж, зураг\nхавсаргана', h=0.95)
    diamond(ax, 7.2, ya, '')
    ax.text(7.2, ya + 0.45, 'Сүлжээ байна уу?', ha='center', va='bottom', fontsize=8.2)
    box(ax, 8.95, ya, 'Outbox-д хадгалж,\nсүлжээ сэргэхэд\nилгээнэ', h=0.95, fc='#f1f5f9')
    box(ax, 7.2, ys, 'Эрх шалгаж;\nIdempotency-Key-ээр\nдавхардлыг хаана', w=2.3, h=0.95)
    box(ax, 9.75, ys, 'Оноог хариултаас\nтооцож, бүсийг\nшинэчилнэ', h=0.95)
    diamond(ax, 11.45, ys, '')
    ax.text(11.45, ys - 0.45, 'Оноо < 85%?', ha='center', va='top', fontsize=8.2)
    end(ax, 11.45, ys + 0.62)
    box(ax, 13.3, ys, 'Хариуцагчид 7 хоногийн\nзасах ажил үүсгэж,\nмэдэгдэнэ', w=2.4, h=0.95)
    box(ax, 13.3, ym, 'Дутагдлыг засаж,\n«дууссан» болгоно')
    box(ax, 15.9, ym, 'Менежер\nбаталгаажуулна\n(sign-off)', h=0.95)
    box(ax, 15.9, ys, 'Дараагийн аудитаар\nсайжралтыг шалгана\n(PDCA)', w=2.3, h=0.95)
    end(ax, 17.55, ys)
    route(ax, [(2.0, ya), (2.175, ya)])
    route(ax, [(4.225, ya), (4.475, ya)])
    route(ax, [(6.525, ya), (6.75, ya)])
    route(ax, [(7.65, ya), (7.925, ya)], 'үгүй', (7.62, ya + 0.1))
    route(ax, [(7.2, ya - 0.32), (7.2, ys + 0.475)], 'тийм', (7.27, ya - 0.62))
    # Сүлжээ сэргэхэд outbox-ийн бичилт «тийм» замд нийлнэ (сумгүй тасархай шугам).
    ax.plot([8.95, 8.95, 7.2], [ya - 0.475, ys + 0.85, ys + 0.85], color=INK, lw=1.1, ls='--', zorder=1)
    ax.text(8.05, ys + 0.77, 'сүлжээ сэргэхэд', fontsize=7.6, color='#374151', ha='center', va='top')
    route(ax, [(8.35, ys), (8.725, ys)])
    route(ax, [(10.775, ys), (11.0, ys)])
    route(ax, [(11.45, ys + 0.32), (11.45, ys + 0.45)], 'үгүй', (11.55, ys + 0.3))
    route(ax, [(11.9, ys), (12.1, ys)], 'тийм', (11.86, ys - 0.3))
    route(ax, [(13.3, ys - 0.475), (13.3, ym + 0.425)])
    route(ax, [(14.325, ym), (14.875, ym)])
    route(ax, [(15.9, ym + 0.475), (15.9, ys - 0.475)])
    route(ax, [(17.05, ys), (17.38, ys)])
    save(fig, 'activity_audit_slide.png')


def activity_objects_slide():
    """Зураг «Объектын урсгалтай үйл ажиллагааны диаграмм»-ын хэвтээ хувилбар (менежерийн эгнээ баруунаас зүүн
    тийш буцаж, урсгал U хэлбэрээр хаагдана)."""
    fig, ax, (ya, ys, ym) = hlanes(['Ажилтан', 'Систем', 'Хариуцагч /\nМенежер'], 17.0)
    start(ax, 1.85, ya)
    box(ax, 3.2, ya, 'Аудит бөглөх')
    obj(ax, 5.6, ya, 'AuditRun\n[draft, утсанд]', w=2.2, h=0.85)
    box(ax, 8.0, ya, 'Аудит илгээх')
    obj(ax, 8.0, ys, 'AuditRun\n[submitted, score]', w=2.3, h=0.85)
    box(ax, 10.45, ys, 'Оноо тооцох,\nбүс шинэчлэх')
    obj(ax, 12.9, ys, 'FiveSLayout.zone\n[lastAuditScore]', w=2.3, h=0.85)
    box(ax, 15.3, ys, 'Засах ажил\nүүсгэх')
    obj(ax, 15.3, ym, 'WorkTask [todo,\nsourceType=audit_run]', w=2.4, h=0.85)
    box(ax, 12.9, ym, 'Засаж дуусгах\n(хариуцагч)')
    obj(ax, 10.45, ym, 'WorkTask\n[done, completedAt]', w=2.3, h=0.85)
    box(ax, 8.0, ym, 'Баталгаажуулах\n(менежер)')
    obj(ax, 5.6, ym, 'WorkTask\n[fixSignedOffAt]', w=2.2, h=0.85)
    end(ax, 3.7, ym)
    route(ax, [(2.0, ya), (2.175, ya)])
    route(ax, [(4.225, ya), (4.5, ya)], colour=BROWN)
    route(ax, [(6.7, ya), (6.975, ya)], colour=BROWN)
    route(ax, [(8.0, ya - 0.425), (8.0, ys + 0.425)], colour=BROWN)
    route(ax, [(9.15, ys), (9.425, ys)], colour=BROWN)
    route(ax, [(11.475, ys), (11.75, ys)], colour=BROWN)
    route(ax, [(14.05, ys), (14.275, ys)], colour=BROWN)
    ax.text(14.16, ys + 0.48, 'оноо < 85%', ha='center', va='bottom', fontsize=7.8, color='#374151')
    route(ax, [(15.3, ys - 0.425), (15.3, ym + 0.425)], colour=BROWN)
    route(ax, [(14.1, ym), (13.925, ym)], colour=BROWN)
    route(ax, [(11.875, ym), (11.6, ym)], colour=BROWN)
    route(ax, [(9.3, ym), (9.025, ym)], colour=BROWN)
    route(ax, [(6.975, ym), (6.7, ym)], colour=BROWN)
    route(ax, [(4.5, ym), (3.87, ym)])
    ax.text(LABEL_W + 0.1, -0.3, 'Тэгш өнцөгт — объект [төлөв]; бор сум — объектын урсгал (object flow).',
            fontsize=7.8, color='#7c2d12')
    save(fig, 'activity_objects_slide.png')


if __name__ == '__main__':
    activity_task_slide()
    activity_audit_slide()
    activity_objects_slide()
    print('slide uml ok')
