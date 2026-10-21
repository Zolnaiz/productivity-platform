"""Use-case диаграмууд. python make_usecases.py -> latex/Figures/uc_*.png, usecase_slide.png

Use-case нь оролцогчийн зорилго (UML 2.5.1, Jacobson, Cockburn): «нэвтрэх», «харах» зэрэг
дэд функцийг оруулаагүй. Дипломд оролцогч бүрээр нь гурван багц (package) диаграм, илтгэлд
бүх 22-ыг нэг дор харуулсан диаграм гаргана.
"""
import os
import textwrap

import matplotlib

matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import Ellipse, Rectangle

plt.rcParams['font.family'] = 'Arial'
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'latex', 'Figures')
INK = '#1f2937'
LINE = '#6b7280'
BLUE = '#dbeafe'
BLUE_E = '#1d4ed8'
CORE = '#bfdbfe'
HELPER = '#fef3c7'
HELPER_E = '#b45309'

# (дугаар, нэр) — дугаарлалт нь дипломын 2-р бүлэгтэй ижил
EMPLOYEE = [(1, 'Оноосон ажлаа гүйцэтгэх'), (2, 'Өдрийн ажлын бүртгэл хөтлөх'),
            (3, 'Долоо хоногийн тайлан бичих'), (4, 'Сарын тайлангаа өөрийн бүртгэлээс бэлтгэх'),
            (5, 'Улаан шошгоор дутагдал бүртгэх'), (6, 'Сайжруулалтын санаа гаргах'),
            (7, 'Хувийн бүртгэлээ удирдах'), (8, '5S аудит хийх')]
MANAGER = [(9, 'Төсөл үүсгэж, ажил оноож хянах'), (10, 'Сарын төлөвлөгөө гаргах'),
           (11, 'Өглөөний хурал хөтлөх'), (12, 'Gemba явалт хийх'), (13, 'Санааг хянаж шийдвэрлэх'),
           (14, 'Багийн бүтээмжийг дүгнэх'), (15, 'Хагас жил, жилийн тайлан гаргах'),
           (16, 'Сарын тайланг хааж батлах')]
ADMIN = [(17, 'Хэрэглэгч урьж, эрх олгох'), (18, 'Хэлтэс, байгууллагын тохиргоо хийх'),
         (19, '5S талбай, стандарт тохируулах'), (20, 'Аудитын шалгах хуудас боловсруулах'),
         (21, 'Үйл ажиллагааны түүх шалгах')]
SYSTEM = [(22, 'Сануулга илгээх, аудит товлох')]
TASK = 'Ажил үүсгэж мэдэгдэх'
AI = 'AI-аар тойм ноороглох'
INCLUDES = (8, 9, 12, 13)  # «include» Ажил үүсгэж мэдэгдэх
SHORT = {4: 'Сарын тайлангаа бэлтгэх'}  # илтгэлийн диаграмд багтахаар товчилсон нэр


def _canvas(w, h):
    fig, ax = plt.subplots(figsize=(w, h))
    ax.set_xlim(0, w)
    ax.set_ylim(0, h)
    ax.axis('off')
    return fig, ax


def _save(fig, name):
    fig.savefig(os.path.join(OUT, name), dpi=200, bbox_inches='tight', facecolor='white')
    plt.close(fig)


def _stick(ax, x, y, name, size=11.5):
    ax.add_patch(plt.Circle((x, y + 0.62), 0.16, fc='white', ec=INK, lw=1.4))
    ax.plot([x, x], [y + 0.46, y + 0.06], color=INK, lw=1.4)
    ax.plot([x - 0.25, x + 0.25], [y + 0.33, y + 0.33], color=INK, lw=1.4)
    ax.plot([x, x - 0.2], [y + 0.06, y - 0.25], color=INK, lw=1.4)
    ax.plot([x, x + 0.2], [y + 0.06, y - 0.25], color=INK, lw=1.4)
    ax.text(x, y - 0.35, name, ha='center', va='top', fontsize=size, fontweight='bold')


def _use_case(ax, x, y, w, h, uc, name, size, wrap, inline=False):
    ax.add_patch(Ellipse((x, y), w, h, fc=CORE, ec=BLUE_E, lw=1.6))
    label = '\n'.join(textwrap.wrap(name, wrap))
    if inline:
        ax.text(x - w / 2 + 0.42, y, '%02d' % uc, ha='center', va='center', fontsize=size - 1, fontweight='bold',
                color=BLUE_E)
        ax.text(x + 0.18, y, label, ha='center', va='center', fontsize=size, color=INK, linespacing=1.05)
    else:
        ax.text(x, y + h * 0.3, 'UC-%02d' % uc, ha='center', va='center', fontsize=size - 1.5, fontweight='bold',
                color=BLUE_E)
        ax.text(x, y - h * 0.12, label, ha='center', va='center', fontsize=size, color=INK, linespacing=1.05)


def _helper(ax, x, y, w, h, name, size, wrap=20):
    ax.add_patch(Ellipse((x, y), w, h, fc=HELPER, ec=HELPER_E, lw=1.3, ls='--'))
    ax.text(x, y, '\n'.join(textwrap.wrap(name, wrap)), ha='center', va='center', fontsize=size, color=INK,
            linespacing=1.05)


def _arrow(ax, p, q, label=None, dashed=False, head=True, label_at=0.5, label_dy=0.12):
    style = '-|>' if head else '-'
    ax.annotate('', xy=q, xytext=p, arrowprops=dict(arrowstyle=style, color=INK if dashed else LINE,
                                                     lw=1.0, ls='--' if dashed else '-', shrinkA=0, shrinkB=0))
    if label:
        ax.text(p[0] + (q[0] - p[0]) * label_at, p[1] + (q[1] - p[1]) * label_at + label_dy, label, ha='center',
                va='bottom', fontsize=8.5, style='italic', color='#374151',
                bbox=dict(fc='white', ec='none', pad=0.6))


def _package(name, title, actor_name, cases, helpers, includes_to=None, extend=None, system_actor=None):
    """Нэг оролцогчийн багц: баруун талд нэг багана use-case, зүүн талд оролцогч."""
    row = 1.15
    n = len(cases) + (len(system_actor[1]) if system_actor else 0)
    height = n * row + 1.2
    wide = bool(includes_to or extend)
    width = 10.4 if wide else 7.4
    fig, ax = _canvas(width, height)
    ax.add_patch(Rectangle((2.0, 0.2), width - 2.2, height - 0.4, fc='white', ec=INK, lw=1.4))
    ax.text(2.0 + (width - 2.2) / 2, height - 0.45, title, ha='center', va='center', fontsize=12.5, fontweight='bold')
    cx, cw, ch = 4.6, 4.4, 0.98
    ys = {}
    for i, (uc, text) in enumerate(cases):
        y = height - 1.25 - i * row
        ys[uc] = y
        _use_case(ax, cx, y, cw, ch, uc, text, 10.5, 27)
    _stick(ax, 0.95, height / 2 + 0.2 - (0.6 if system_actor else 0), actor_name)
    fy = height / 2 + 0.2 - (0.6 if system_actor else 0) + 0.3
    for uc in ys:
        _arrow(ax, (1.25, fy), (cx - cw / 2 + 0.12, ys[uc]), head=False)
    if system_actor:
        sname, scases = system_actor
        for j, (uc, text) in enumerate(scases):
            y = height - 1.25 - (len(cases) + j) * row
            ys[uc] = y
            _use_case(ax, cx, y, cw, ch, uc, text, 10.5, 27)
            _stick(ax, 0.95, y - 0.3, sname)
            _arrow(ax, (1.25, y), (cx - cw / 2, y), head=False)
    hx, hw, hh = 8.7, 2.5, 0.8
    if includes_to:
        targets = [ys[u] for u in includes_to]
        hy = sum(targets) / len(targets)
        _helper(ax, hx, hy, hw, hh, TASK, 9.5)
        for u in includes_to:
            _arrow(ax, (cx + cw / 2 - 0.05, ys[u]), (hx - hw / 2 + 0.02, hy), '«include»' if u == includes_to[0] else None,
                   dashed=True, label_at=0.55)
    if extend:
        y = ys[extend]
        _helper(ax, hx, y - 0.0, hw, hh, AI, 9.5)
        _arrow(ax, (hx - hw / 2, y), (cx + cw / 2, y), '«extend»', dashed=True)
    _save(fig, name)


def _slide():
    """Илтгэлийн нэгдсэн диаграм: бүх 22 use-case, оролцогч дүрүүдийн өвлөлттэй."""
    row = 0.43
    left = EMPLOYEE + [None] + SYSTEM  # None = туслах use-case «Ажил үүсгэж мэдэгдэх»
    right = MANAGER + [None] + ADMIN  # None = «AI-аар тойм ноороглох»
    gap = 0.32  # туслах use-case-ийн өмнөх зай: «include»/«extend» шошго багтана
    height = len(right) * row + 1.9 + gap
    width = 16.0
    fig, ax = _canvas(width, height)
    ax.add_patch(Rectangle((2.5, 0.25), 11.0, height - 0.5, fc='white', ec=INK, lw=1.4))
    ax.text(8.0, height - 0.55, 'Байгууллагын бүтээмжийн платформ', ha='center', va='center', fontsize=14,
            fontweight='bold')
    lx, rx, w, h = 5.0, 11.0, 4.6, 0.4
    ly = {}
    for i, item in enumerate(left):
        y = height - 1.4 - i * row - (gap if i >= len(EMPLOYEE) else 0)
        if item is None:
            _helper(ax, lx, y, w - 0.4, h, TASK, 11, 40)
            ly['task'] = y
        else:
            ly[item[0]] = y
            _use_case(ax, lx, y, w, h, item[0], SHORT.get(item[0], item[1]), 12, 60, inline=True)
    ry = {}
    for i, item in enumerate(right):
        y = height - 1.4 - i * row - (gap if i >= len(MANAGER) else 0)
        if item is None:
            _helper(ax, rx, y, w - 0.4, h, AI, 11, 40)
            ry['ai'] = y
        else:
            ry[item[0]] = y
            _use_case(ax, rx, y, w, h, item[0], item[1], 12, 60, inline=True)
    # оролцогчид
    emp_y = (ly[1] + ly[8]) / 2
    _stick(ax, 1.1, emp_y - 0.3, 'Ажилтан')
    for uc in range(1, 9):
        _arrow(ax, (1.4, emp_y), (lx - w / 2 + 0.1, ly[uc]), head=False)
    sys_y = ly[22]
    _stick(ax, 1.1, sys_y - 0.3, 'Цагийн хуваарь')
    _arrow(ax, (1.4, sys_y), (lx - w / 2, sys_y), head=False)
    man_y = (ry[9] + ry[16]) / 2
    _stick(ax, 14.9, man_y - 0.3, 'Менежер')
    for uc in range(9, 17):
        _arrow(ax, (14.6, man_y), (rx + w / 2 - 0.1, ry[uc]), head=False)
    adm_y = (ry[17] + ry[21]) / 2
    _stick(ax, 14.9, adm_y - 0.3, 'Админ')
    for uc in range(17, 22):
        _arrow(ax, (14.6, adm_y), (rx + w / 2 - 0.1, ry[uc]), head=False)
    # өвлөлт: админ → менежер → ажилтан (UML generalization)
    _arrow(ax, (14.9, adm_y + 0.9), (14.9, man_y - 0.95), dashed=True)
    ax.text(15.25, (adm_y + man_y) / 2 + 0.1, 'өвлөнө', rotation=90, va='center', fontsize=9)
    # include / extend
    for u in INCLUDES:
        if u == 8:
            _arrow(ax, (lx, ly[8] - h / 2), (lx, ly['task'] + h / 2), dashed=True)
            ax.text(lx + 0.35, (ly[8] + ly['task']) / 2 - 0.02, '«include»', fontsize=8.5, style='italic', va='center')
        else:
            _arrow(ax, (rx - w / 2 + 0.05, ry[u]), (lx + (w - 0.4) / 2, ly['task']), dashed=True)
    ax.text(8.0, (ly['task'] + ry[9]) / 2 + 0.6, '«include»', fontsize=8.5, style='italic', ha='center')
    ax.text(8.0, 0.55, 'Дүрийн шатлал: админ → менежер → ажилтан. Дээд дүр доод дүрийн use-case-ийг өвлөнө',
            ha='center', va='center', fontsize=10, style='italic', color='#374151')
    _arrow(ax, (rx, ry['ai'] + h / 2), (rx, ry[16] - h / 2), dashed=True)
    ax.text(rx + 0.35, (ry['ai'] + ry[16]) / 2 - 0.02, '«extend»', fontsize=8.5, style='italic', va='center')
    _save(fig, 'usecase_slide.png')


def main():
    os.makedirs(OUT, exist_ok=True)
    _package('uc_employee.png', 'Ажилтны use-case-ууд', 'Ажилтан', EMPLOYEE, None, includes_to=(8,))
    _package('uc_manager.png', 'Менежерийн use-case-ууд', 'Менежер', MANAGER, None, includes_to=(9, 12, 13),
             extend=16)
    _package('uc_admin.png', 'Админ ба системийн use-case-ууд', 'Админ', ADMIN, None, system_actor=('Цагийн хуваарь', SYSTEM))
    _slide()
    print('use-case diagrams ok')


if __name__ == '__main__':
    main()
