"""UML диаграмууд: класс, дараалал, үйл ажиллагаа. python make_uml.py -> latex/Figures/*.png"""
import os

import matplotlib

matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, Rectangle, Polygon

plt.rcParams['font.family'] = 'Arial'
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'latex', 'Figures')
INK = '#1f2937'
HEAD = '#dbeafe'
GREY = '#6b7280'


def canvas(w, h):
    fig, ax = plt.subplots(figsize=(w, h))
    ax.set_xlim(0, w)
    ax.set_ylim(0, h)
    ax.axis('off')
    return fig, ax


def save(fig, name):
    fig.savefig(os.path.join(OUT, name), dpi=200, bbox_inches='tight', facecolor='white')
    plt.close(fig)


# ---------------------------------------------------------------- класс
def uml_class(ax, x, y, name, attrs, methods=(), w=2.6, size=7.6):
    """(x, y) нь дээд зүүн булан. Доод ирмэгийн y-г буцаана."""
    line = 0.2
    head = 0.34
    h_attr = line * max(len(attrs), 1) + 0.1
    h_meth = line * len(methods) + 0.1 if methods else 0
    total = head + h_attr + h_meth
    ax.add_patch(Rectangle((x, y - total), w, total, fc='white', ec=INK, lw=1, zorder=2))
    ax.add_patch(Rectangle((x, y - head), w, head, fc=HEAD, ec=INK, lw=1, zorder=2))
    ax.text(x + w / 2, y - head / 2, name, ha='center', va='center', fontsize=size + 1, fontweight='bold', zorder=3)
    for i, a in enumerate(attrs):
        ax.text(x + 0.08, y - head - 0.14 - i * line, a, fontsize=size, va='center', zorder=3)
    if methods:
        top = y - head - h_attr
        ax.plot([x, x + w], [top, top], color=INK, lw=1, zorder=3)
        for i, m in enumerate(methods):
            ax.text(x + 0.08, top - 0.14 - i * line, m, fontsize=size, va='center', zorder=3)
    return (x, y, w, total)


def centre(box):
    x, y, w, h = box
    return x + w / 2, y - h / 2


def edge(box, side):
    x, y, w, h = box
    return {'l': (x, y - h / 2), 'r': (x + w, y - h / 2), 't': (x + w / 2, y), 'b': (x + w / 2, y - h)}[side]


def assoc(ax, a, sa, b, sb, m1='', m2='', label='', dashed=False, arrow=None):
    (x1, y1), (x2, y2) = edge(a, sa), edge(b, sb)
    ax.plot([x1, x2], [y1, y2], color=GREY, lw=0.9, ls='--' if dashed else '-', zorder=1)
    if arrow:
        ax.annotate('', xy=(x2, y2), xytext=(x1 + (x2 - x1) * 0.85, y1 + (y2 - y1) * 0.85),
                    arrowprops=dict(arrowstyle=arrow, color=GREY, lw=0.9))
    def near(px, py, qx, qy, t=0.12):
        return px + (qx - px) * t, py + (qy - py) * t
    if m1:
        px, py = near(x1, y1, x2, y2)
        ax.text(px + 0.08, py + 0.08, m1, fontsize=7, color=INK)
    if m2:
        px, py = near(x2, y2, x1, y1)
        ax.text(px + 0.08, py + 0.08, m2, fontsize=7, color=INK)
    if label:
        ax.text((x1 + x2) / 2, (y1 + y2) / 2, label, fontsize=7, ha='center', va='center', style='italic',
                bbox=dict(fc='white', ec='none', pad=0.5))


def class_analysis_clean():
    """Шинжилгээний класс диаграмм, илүүц холбоосгүй."""
    fig, ax = canvas(13, 10.4)
    org = uml_class(ax, 5.2, 10.2, 'Organization', ['- id: UUID', '- name: string', '- code: string',
                                                    '- settings: JSON'], ['+ clock(): TimeZone'])
    dept = uml_class(ax, 0.3, 10.2, 'Department', ['- id: UUID', '- name: string'])
    proj = uml_class(ax, 10.2, 10.2, 'Project', ['- id: UUID', '- name: string', '- status', '- progress: int',
                                                 '- dueDate: date'])
    user = uml_class(ax, 0.3, 7.8, 'User', ['- id: UUID', '- email: string', '- role: UserRole',
                                             '- departmentId', '- isActive: bool'], ['+ can(permission): bool'])
    task = uml_class(ax, 5.2, 7.6, 'Task', ['- id: UUID', '- title: string', '- status: TaskStatus',
                                            '- priority', '- dueDate: date', '- sourceType, sourceId',
                                            '- completedAt'], ['+ isLate(today): bool', '+ complete()'])
    layout = uml_class(ax, 10.2, 7.4, 'FiveSLayout', ['- id: UUID', '- zones: Zone[]', '- auditTiers',
                                                     '- version'], ['+ zoneOf(id): Zone'])
    worklog = uml_class(ax, 0.3, 4.9, 'WorkLog', ['- userId', '- day: date', '- done, next: text'])
    run = uml_class(ax, 5.2, 4.3, 'AuditRun', ['- id: UUID', '- zoneId', '- answers: Answer[]', '- score: int',
                                               '- status'], ['+ needsFollowUp(): bool'])
    tmpl = uml_class(ax, 10.2, 4.7, 'AuditTemplate', ['- id: UUID', '- title: string', '- questions: Question[]'],
                     ['+ score(answers): int'])
    checkin = uml_class(ax, 0.3, 3.2, 'WeeklyCheckin', ['- userId', '- week: date', '- plans, problems'])
    idea = uml_class(ax, 5.2, 1.5, 'Idea', ['- authorId', '- title', '- status', '- reviewNote'])
    gemba = uml_class(ax, 10.2, 2.4, 'GembaWalk', ['- walkerId', '- walkedOn: date', '- observations',
                                                  '- followUps[]'])
    notif = uml_class(ax, 0.3, 1.3, 'Notification', ['- userId', '- title, body', '- link', '- readAt'])
    assoc(ax, org, 'l', dept, 'r', '1', '*')
    assoc(ax, org, 'r', proj, 'l', '1', '*')
    assoc(ax, org, 'b', task, 't', '1', '*')
    assoc(ax, dept, 'b', user, 't', '1', '*')
    assoc(ax, user, 'r', task, 'l', '1', '*', 'хариуцна')
    assoc(ax, layout, 'b', tmpl, 't', '', '', 'аудитын шат')
    assoc(ax, tmpl, 'l', run, 'r', '1', '*')
    assoc(ax, run, 't', task, 'b', '1', '0..1', 'үүсгэнэ', arrow='-|>')
    assoc(ax, user, 'b', worklog, 't', '1', '*')
    assoc(ax, worklog, 'b', checkin, 't', '', '', 'нэгтгэнэ', dashed=True)

    def route(points, label='', lx=None, ly=None):
        xs, ys = zip(*points)
        ax.plot(xs[:-1] + (xs[-1],), ys, color=GREY, lw=0.9, zorder=1)
        ax.annotate('', xy=points[-1], xytext=points[-2], arrowprops=dict(arrowstyle='-|>', color=GREY, lw=0.9))
        if label:
            ax.text(lx, ly, label, fontsize=7, style='italic', ha='center', bbox=dict(fc='white', ec='none', pad=0.5))

    # Санаа батлагдвал, Gemba-гийн дараагийн алхам бүр ажил болно
    ix, iy = edge(idea, 'l')
    route([(ix, iy), (4.75, iy), (4.75, 5.9), (5.2, 5.9)], 'үүсгэнэ', 4.75, 3.0)
    gx, gy = edge(gemba, 'l')
    route([(gx, gy), (9.75, gy), (9.75, 5.6), (7.8, 5.6)], 'үүсгэнэ', 9.75, 2.9)
    # Мэдэгдэл хэрэглэгчид очно
    nx, ny = edge(notif, 'l')
    route([(nx, ny), (0.12, ny), (0.12, 6.9), (0.3, 6.9)], '', 0, 0)
    ax.text(0.2, 0.2, '', fontsize=1)
    save(fig, 'class_analysis.png')


def class_design():
    fig, ax = canvas(13, 7.6)
    ctrl = uml_class(ax, 0.3, 7.3, '«controller»\nOperationsController', [],
                     ['+ createAuditRun(dto)', '+ createTask(dto)', '+ updateTask(id, dto)', '+ getTasks(query)'],
                     w=3.4)
    guard = uml_class(ax, 0.3, 4.4, '«guard»\nPermissionsGuard', ['- rolePermissions: Map'],
                      ['+ canActivate(ctx): bool'], w=3.4)
    jwt = uml_class(ax, 0.3, 2.3, '«guard»\nJwtAuthGuard', [], ['+ canActivate(ctx): bool'], w=3.4)
    svc = uml_class(ax, 4.7, 7.3, '«service»\nOperationsService', ['- tasks: Repository<Task>',
                                                                   '- auditRuns: Repository<AuditRun>'],
                    ['+ createAuditRun(dto, user)', '- correctiveWorkFor(run, user)', '+ createTask(dto, user)',
                     '- findOneScoped(repo, id, user)'], w=3.8)
    notif = uml_class(ax, 4.7, 3.6, '«service»\nNotificationsService', ['- notifications: Repository'],
                      ['+ notify(request)', '+ markRead(id, user)'], w=3.8)
    remind = uml_class(ax, 4.7, 1.6, '«cron»\nDailyReminderService', [], ['+ remind(now)'], w=3.8)
    repo = uml_class(ax, 9.4, 7.3, '«repository»\nRepository<T> (TypeORM)', [],
                     ['+ find(options)', '+ save(entity)', '+ findOne(options)'], w=3.4)
    ent = uml_class(ax, 9.4, 5.0, '«entity»\nTask / AuditRun', ['- organizationId', '- ...'], [], w=3.4)
    db = uml_class(ax, 9.4, 3.2, '«database»\nPostgreSQL', ['25 хүснэгт'], [], w=3.4)
    assoc(ax, ctrl, 'r', svc, 'l', '', '', 'дуудна', arrow='-|>')
    assoc(ax, guard, 't', ctrl, 'b', '', '', 'хамгаална', dashed=True, arrow='-|>')
    assoc(ax, jwt, 't', guard, 'b', '', '', 'дараа нь', dashed=True, arrow='-|>')
    assoc(ax, svc, 'r', repo, 'l', '', '', 'ашиглана', arrow='-|>')
    assoc(ax, svc, 'b', notif, 't', '', '', 'мэдэгдэнэ', arrow='-|>')
    assoc(ax, remind, 't', notif, 'b', '', '', '', arrow='-|>')
    assoc(ax, repo, 'b', ent, 't', '', '', '', dashed=True)
    assoc(ax, ent, 'b', db, 't', '', '', 'map', dashed=True)
    save(fig, 'class_design.png')


# ---------------------------------------------------------------- дараалал
def sequence(name, parts, steps, width=13, title=None):
    n = len(parts)
    rows = len(steps)
    h = 1.6 + rows * 0.55
    fig, ax = canvas(width, h)
    xs = [0.9 + i * (width - 1.8) / (n - 1) for i in range(n)]
    top = h - 0.3
    for x, (label, kind) in zip(xs, parts):
        if kind == 'actor':
            ax.add_patch(plt.Circle((x, top - 0.12), 0.1, fc='white', ec=INK))
            ax.plot([x, x], [top - 0.22, top - 0.45], color=INK, lw=1)
            ax.plot([x - 0.15, x + 0.15], [top - 0.3, top - 0.3], color=INK, lw=1)
            ax.plot([x, x - 0.12], [top - 0.45, top - 0.6], color=INK, lw=1)
            ax.plot([x, x + 0.12], [top - 0.45, top - 0.6], color=INK, lw=1)
            ax.text(x, top - 0.72, label, ha='center', va='top', fontsize=8.5, fontweight='bold')
        else:
            ax.add_patch(FancyBboxPatch((x - 0.9, top - 0.75), 1.8, 0.6, boxstyle='round,pad=0,rounding_size=0.05',
                                        fc=HEAD, ec=INK, lw=1))
            ax.text(x, top - 0.45, label, ha='center', va='center', fontsize=8.2, fontweight='bold')
        ax.plot([x, x], [top - 0.95, 0.2], color=GREY, lw=0.8, ls='--', zorder=0)
    y = top - 1.3
    for step in steps:
        a, b, text = step[0], step[1], step[2]
        style = step[3] if len(step) > 3 else 'call'
        if a == 'frame':
            ax.add_patch(Rectangle((0.3, y - 0.05), width - 0.6, 0.4, fc='#fef3c7', ec='#b45309', lw=0.8, alpha=0.8))
            ax.text(0.4, y + 0.15, text, fontsize=7.8, va='center', color='#78350f', fontweight='bold')
            y -= 0.55
            continue
        x1, x2 = xs[a], xs[b]
        if a == b:
            ax.annotate('', xy=(x1 + 0.05, y - 0.22), xytext=(x1 + 0.05, y),
                        arrowprops=dict(arrowstyle='-|>', color=INK, lw=0.9,
                                        connectionstyle='arc,angleA=0,angleB=0,armA=18,armB=18,rad=0'))
            ax.text(x1 + 0.35, y - 0.1, text, fontsize=7.8, va='center')
        else:
            ax.annotate('', xy=(x2, y), xytext=(x1, y),
                        arrowprops=dict(arrowstyle='-|>' if style == 'call' else '->', color=INK, lw=0.9,
                                        ls='--' if style == 'reply' else '-'))
            ax.text((x1 + x2) / 2, y + 0.06, text, fontsize=7.8, ha='center', va='bottom')
        y -= 0.55
    save(fig, name)


def sequences():
    sequence('seq_login.png', [('Хэрэглэгч', 'actor'), ('Нэвтрэх UI', 'box'), ('AuthController', 'box'),
                               ('AuthService', 'box'), ('UsersRepository', 'box')], [
        (0, 1, 'и-мэйл, нууц үг оруулна'),
        (1, 2, 'POST /api/auth/login'),
        (2, 3, 'login(dto)'),
        (3, 4, 'findByEmail(email)'),
        (4, 3, 'User', 'reply'),
        (3, 3, 'нууц үгийн hash шалгах'),
        ('frame', None, '[алдаатай] 401 AUTH_INVALID_CREDENTIALS буцаана'),
        (3, 3, 'JWT access + refresh токен үүсгэх'),
        (3, 2, 'токен, хэрэглэгч, эрхүүд', 'reply'),
        (2, 1, '200 OK', 'reply'),
        (1, 0, 'нүүр хуудас (Миний өдөр)', 'reply'),
    ])
    sequence('seq_audit.png', [('Ажилтан', 'actor'), ('Гар утасны апп', 'box'), ('Outbox', 'box'),
                               ('OperationsController', 'box'), ('OperationsService', 'box'),
                               ('Notifications', 'box')], [
        (0, 1, 'QR уншуулна'),
        (1, 3, 'GET бүс, шалгах хуудас'),
        (3, 1, 'асуултууд, стандарт зураг', 'reply'),
        (0, 1, 'хариулт, зураг оруулна'),
        (1, 1, 'scoreAnswers() — оноо'),
        (1, 3, 'POST /api/audit-runs'),
        ('frame', None, '[сүлжээгүй] Outbox-д хадгалж, сүлжээ сэргэхэд дахин илгээнэ'),
        (3, 4, 'createAuditRun(dto, user)'),
        (4, 4, 'хадгалах, бүсийн оноо шинэчлэх'),
        ('frame', None, '[оноо < 85%] засах ажил үүсгэнэ; нээлттэй засвар байвал түүн дээр нэмнэ'),
        (4, 4, 'correctiveWorkFor(run) → createTask'),
        (4, 5, 'notify(бүсийн эзэн)'),
        (4, 3, 'AuditRun', 'reply'),
        (3, 1, '201 Created', 'reply'),
        (1, 0, 'оноо, үүссэн ажил', 'reply'),
    ])
    sequence('seq_close.png', [('Cron (цаг тутам)', 'box'), ('ReportArchiveService', 'box'), ('Organizations', 'box'),
                               ('MonthlyReport', 'box'), ('monthly_report_closes', 'box'), ('Менежер', 'actor')], [
        (0, 1, 'closePreviousMonth(now)'),
        (1, 2, 'байгууллагуудыг авах'),
        (2, 1, 'цагийн бүс, хаах өдөр', 'reply'),
        ('frame', None, '[байгууллага бүрт] өнөөдөр < хаах өдөр эсвэл аль хэдийн хаасан бол алгасна'),
        (1, 3, 'selectMonthRecords(өнгөрсөн сар, tz)'),
        (3, 1, 'сарын бүртгэлүүд', 'reply'),
        (1, 4, 'хуулбарыг хадгалах (snapshot)'),
        (5, 1, 'GET /api/operations/monthly-report'),
        (1, 3, 'buildMonthlyReport(snapshot)'),
        (1, 5, 'хаагдсан тайлан', 'reply'),
    ])
    sequence('seq_gemba.png', [('Менежер', 'actor'), ('Gemba хуудас', 'box'), ('GembaController', 'box'),
                               ('GembaService', 'box'), ('OperationsService', 'box'), ('Хариуцагч', 'actor')], [
        (0, 1, 'бүс, ажиглалт, яриа, дараагийн алхмууд'),
        (1, 2, 'POST /api/gemba'),
        (2, 2, "шалгах: 'gemba:walk'"),
        (2, 3, 'record(dto, user)'),
        (3, 3, 'явалтыг хадгалах'),
        ('frame', None, '[дараагийн алхам бүрт] хариуцагчгүй бол явалт хийсэн менежерт'),
        (3, 4, 'createTask(source = gemba_walk)'),
        (4, 5, 'мэдэгдэл: танд ажил оноогдлоо'),
        (3, 2, 'явалт + үүссэн ажлууд', 'reply'),
        (2, 1, '201 Created', 'reply'),
        (1, 0, 'долоо хоногийн биелэлт шинэчлэгдэнэ', 'reply'),
    ])
    sequence('seq_task.png', [('Менежер', 'actor'), ('Вэб апп', 'box'), ('PermissionsGuard', 'box'),
                              ('OperationsService', 'box'), ('Notifications', 'box'), ('Ажилтан', 'actor')], [
        (0, 1, 'ажил, хариуцагч, хугацаа'),
        (1, 2, 'POST /api/tasks'),
        (2, 2, "шалгах: 'tasks:create'"),
        ('frame', None, '[эрхгүй] 403 FORBIDDEN'),
        (2, 3, 'createTask(dto, user)'),
        (3, 3, 'давхардал шалгах (sourceType, sourceId)'),
        (3, 4, 'notify(assignee)'),
        (4, 5, '«Танд ажил оноогдлоо»'),
        (3, 1, '201 Task', 'reply'),
        (5, 1, 'төлөв: хийгдэж байна → дууссан (PATCH)'),
        (1, 0, 'явцын самбар шинэчлэгдэнэ', 'reply'),
    ])


# ---------------------------------------------------------------- үйл ажиллагаа
def activity():
    lanes = ['Менежер', 'Систем', 'Ажилтан']
    fig, ax = canvas(12, 11)
    lw = 12 / 3
    for i, lane in enumerate(lanes):
        ax.add_patch(Rectangle((i * lw, 0), lw, 10.4, fc='white', ec=INK, lw=1))
        ax.add_patch(Rectangle((i * lw, 10.4), lw, 0.5, fc=HEAD, ec=INK, lw=1))
        ax.text(i * lw + lw / 2, 10.65, lane, ha='center', va='center', fontsize=10, fontweight='bold')

    def act(lane, y, text, w=3.2):
        x = lane * lw + lw / 2
        ax.add_patch(FancyBboxPatch((x - w / 2, y - 0.3), w, 0.6, boxstyle='round,pad=0,rounding_size=0.25',
                                    fc='#eef2ff', ec=INK, lw=1))
        ax.text(x, y, text, ha='center', va='center', fontsize=8.3)
        return x, y

    def decision(lane, y, text):
        x = lane * lw + lw / 2
        ax.add_patch(Polygon([[x, y + 0.35], [x + 0.5, y], [x, y - 0.35], [x - 0.5, y]], fc='#fef3c7', ec=INK))
        ax.text(x - 0.6, y, text, fontsize=7.8, ha='right', va='center')
        return x, y

    def flow(p, q, label=''):
        (x1, y1), (x2, y2) = p, q
        if abs(x1 - x2) < 0.01:
            ax.annotate('', xy=(x2, y2 + 0.3), xytext=(x1, y1 - 0.3), arrowprops=dict(arrowstyle='-|>', color=INK))
        else:
            ax.annotate('', xy=(x2 - 1.6 if x2 > x1 else x2 + 1.6, y2), xytext=(x1 + (1.6 if x2 > x1 else -1.6), y1),
                        arrowprops=dict(arrowstyle='-|>', color=INK, connectionstyle='angle,angleA=0,angleB=90'))
        if label:
            ax.text((x1 + x2) / 2 + 0.1, (y1 + y2) / 2, label, fontsize=7.5, color='#374151')

    x0 = lw / 2
    ax.add_patch(plt.Circle((x0, 10.0), 0.15, color=INK))
    a1 = act(0, 9.3, 'Ажил үүсгэж, хариуцагч,\nхугацаа онооно')
    ax.annotate('', xy=(x0, 9.6), xytext=(x0, 9.85), arrowprops=dict(arrowstyle='-|>', color=INK))
    a2 = act(1, 8.3, 'Эрх шалгаж, ажлыг хадгална')
    a3 = act(1, 7.3, 'Хариуцагчид мэдэгдэл илгээнэ')
    a4 = act(2, 6.3, 'Утас/вэбээс ажлаа харна')
    a5 = act(2, 5.3, 'Ажлыг гүйцэтгэж,\nтөлөв шинэчилнэ')
    d1 = decision(1, 4.3, 'Хугацаа хэтэрсэн үү?')
    a6 = act(1, 3.3, 'Өглөөний сануулга,\n«хоцорсон» бүлэгт оруулна')
    a7 = act(2, 2.3, 'Ажлыг «дууссан» болгоно')
    a8 = act(1, 1.3, 'completedAt хадгалж,\nсарын тайланд тусгана')
    a9 = act(0, 1.3, 'Явцын самбар, хурал дээр\nүр дүнг харна')
    def path(points, label='', at=None):
        xs, ys = zip(*points)
        ax.plot(xs, ys, color=INK, lw=1.1)
        ax.annotate('', xy=points[-1], xytext=points[-2], arrowprops=dict(arrowstyle='-|>', color=INK, lw=1.1))
        if label:
            ax.text(at[0], at[1], label, fontsize=7.8, color='#374151')

    path([(3.6, 9.3), (6, 9.3), (6, 8.6)])
    path([(6, 8.0), (6, 7.6)])
    path([(7.6, 7.3), (10, 7.3), (10, 6.6)])
    path([(10, 6.0), (10, 5.6)])
    path([(8.4, 5.3), (6, 5.3), (6, 4.65)])
    path([(6, 3.95), (6, 3.6)], 'тийм', (6.1, 3.72))
    path([(6.5, 4.3), (10, 4.3), (10, 2.6)], 'үгүй', (7.0, 4.38))
    path([(7.6, 3.3), (9.2, 3.3), (9.2, 2.6)])
    path([(8.4, 2.3), (6.8, 2.3), (6.8, 1.6)])
    path([(4.4, 1.3), (3.6, 1.3)])
    ax.add_patch(plt.Circle((x0, 0.45), 0.17, fc='white', ec=INK, lw=1.2))
    ax.add_patch(plt.Circle((x0, 0.45), 0.1, color=INK))
    ax.annotate('', xy=(x0, 0.63), xytext=(x0, 1.0), arrowprops=dict(arrowstyle='-|>', color=INK))
    save(fig, 'activity_task.png')


# ---------------------------------------------------------------- нийтлэг: эгнээтэй activity
# Доорх гурван диаграмм (аудитын activity, объекттой activity, төлөвийн диаграмм) эх кодын бодит урсгалаас
# авсан: audit-records.ts (оноо, 85% босго, 7 хоногийн засах ажил), operations.service.ts signOffFix,
# mobile-flutter outbox.dart. Энэ туслахууд нь зөвхөн тэдгээрийн зурах хэлбэрийг нэг мөр болгоно.


def lanes_canvas(names, w, h, head=0.5):
    fig, ax = canvas(w, h + head + 0.1)
    lw = w / len(names)
    for i, name in enumerate(names):
        ax.add_patch(Rectangle((i * lw, 0), lw, h, fc='white', ec=INK, lw=1))
        ax.add_patch(Rectangle((i * lw, h), lw, head, fc=HEAD, ec=INK, lw=1))
        ax.text(i * lw + lw / 2, h + head / 2, name, ha='center', va='center', fontsize=10, fontweight='bold')
    return fig, ax, lw


def node(ax, x, y, text, w=3.0, h=0.62, fc='#eef2ff', size=8.2, rounding=0.25):
    ax.add_patch(FancyBboxPatch((x - w / 2, y - h / 2), w, h, boxstyle=f'round,pad=0,rounding_size={rounding}',
                                fc=fc, ec=INK, lw=1, zorder=2))
    ax.text(x, y, text, ha='center', va='center', fontsize=size, zorder=3)


def obj(ax, x, y, text, w=2.9, h=0.62):
    """UML объектын зангилаа: тэгш өнцөгт, «Класс: төлөв» хэлбэр, нэрийн доогуур зураастай."""
    ax.add_patch(Rectangle((x - w / 2, y - h / 2), w, h, fc='#fff7ed', ec='#9a3412', lw=1, zorder=2))
    ax.text(x, y, text, ha='center', va='center', fontsize=7.9, color='#7c2d12', zorder=3)


def diamond(ax, x, y, text, side='left'):
    ax.add_patch(Polygon([[x, y + 0.32], [x + 0.45, y], [x, y - 0.32], [x - 0.45, y]], fc='#fef3c7', ec=INK, zorder=2))
    if side == 'left':
        ax.text(x - 0.55, y, text, fontsize=7.8, ha='right', va='center')
    else:
        ax.text(x + 0.55, y, text, fontsize=7.8, ha='left', va='center')


def start(ax, x, y):
    ax.add_patch(plt.Circle((x, y), 0.15, color=INK, zorder=2))


def end(ax, x, y):
    ax.add_patch(plt.Circle((x, y), 0.17, fc='white', ec=INK, lw=1.2, zorder=2))
    ax.add_patch(plt.Circle((x, y), 0.1, color=INK, zorder=3))


def route(ax, points, label='', at=None, dashed=False, colour=INK):
    xs, ys = zip(*points)
    ax.plot(xs, ys, color=colour, lw=1.1, ls='--' if dashed else '-', zorder=1)
    ax.annotate('', xy=points[-1], xytext=points[-2],
                arrowprops=dict(arrowstyle='-|>', color=colour, lw=1.1), zorder=1)
    if label:
        ax.text(at[0], at[1], label, fontsize=7.6, color='#374151',
                bbox=dict(fc='white', ec='none', pad=0.3))


def activity_audit():
    """Activity 2: QR-аар 5S аудит хийх → засах ажил → баталгаажуулалт (UC-08, UC-14)."""
    fig, ax, lw = lanes_canvas(['Ажилтан (гар утас)', 'Систем (API)', 'Талбайн хариуцагч / Менежер'], 13.5, 12.2)
    a, s, m = lw / 2, lw * 1.5, lw * 2.5
    start(ax, a, 11.8)
    node(ax, a, 11.0, 'Талбайн QR шошгыг уншуулна')
    node(ax, a, 10.0, 'Шалгах хуудсыг бөглөж,\nзураг хавсаргана')
    diamond(ax, a, 8.95, 'Сүлжээ\nбайна уу?')
    node(ax, a, 7.75, 'Outbox-д хадгалж,\nсүлжээ сэргэхэд илгээнэ', fc='#f1f5f9')
    node(ax, s, 8.95, 'Эрх, байгууллагыг шалгана;\nIdempotency-Key-ээр давхардлыг хаана', w=3.9)
    node(ax, s, 7.75, 'Оноог хариултаас тооцож,\nбүсийн өнгийг шинэчилнэ', w=3.9)
    diamond(ax, s, 6.55, 'Оноо < 85%?')
    node(ax, s, 5.35, 'Хариуцагчид 7 хоногийн засах\nажил үүсгэж, мэдэгдэнэ (<70% бол яаралтай)', w=4.1)
    node(ax, m, 4.15, 'Дутагдлыг засаж,\nажлыг «дууссан» болгоно')
    node(ax, m, 2.95, 'Менежер засварыг баталгаажуулна\n(sign-off, гүйцэтгэгч өөрөө биш)', w=3.9)
    node(ax, s, 1.75, 'Дараагийн аудитын оноогоор\nсайжралтыг шалгана (PDCA)', w=3.9)
    end(ax, s, 0.5)
    end(ax, s + 1.75, 6.55)  # оноо хангалттай: засах ажил үүсэхгүй, урсгал энд дуусна
    route(ax, [(a, 11.65), (a, 11.31)])
    route(ax, [(a, 10.69), (a, 10.31)])
    route(ax, [(a, 9.69), (a, 9.27)])
    route(ax, [(a, 8.63), (a, 8.06)], 'үгүй', (a + 0.1, 8.33))
    route(ax, [(a + 0.45, 8.95), (s - 1.95, 8.95)], 'тийм', (a + 0.7, 9.08))
    # Сүлжээ сэргэхэд outbox-ийн бичилт «тийм» замд нийлнэ (сумгүй тасархай шугам).
    ax.plot([a + 1.5, a + 1.95, a + 1.95], [7.75, 7.75, 8.95], color=INK, lw=1.1, ls='--', zorder=1)
    ax.text(a + 2.02, 8.3, 'сүлжээ\nсэргэхэд', fontsize=7.4, color='#374151', va='center')
    route(ax, [(s, 8.64), (s, 8.06)])
    route(ax, [(s, 7.44), (s, 6.87)])
    route(ax, [(s, 6.23), (s, 5.66)], 'тийм', (s + 0.1, 5.92))
    route(ax, [(s + 0.45, 6.55), (s + 1.58, 6.55)], 'үгүй', (s + 0.75, 6.68))
    route(ax, [(s + 2.05, 5.35), (m, 5.35), (m, 4.46)])
    route(ax, [(m, 3.84), (m, 3.26)])
    route(ax, [(m, 2.64), (m, 1.75), (s + 1.95, 1.75)])
    route(ax, [(s, 1.44), (s, 0.67)])
    save(fig, 'activity_audit.png')


def activity_objects():
    """Объекттой activity: үйлдэл бүр ямар объектыг ямар төлөвт оруулж байгааг (object flow) харуулна."""
    fig, ax, lw = lanes_canvas(['Ажилтан', 'Систем', 'Хариуцагч / Менежер'], 13.5, 10.6)
    a, s, m = lw / 2, lw * 1.5, lw * 2.5
    start(ax, a, 10.2)
    node(ax, a, 9.4, 'Аудит бөглөх')
    obj(ax, a, 8.3, 'AuditRun\n[draft, утсанд]')
    node(ax, a, 7.2, 'Аудит илгээх')
    obj(ax, s, 7.2, 'AuditRun\n[submitted, score]')
    node(ax, s, 6.0, 'Оноо тооцох, бүс шинэчлэх')
    obj(ax, s, 4.9, 'FiveSLayout.zone\n[lastAuditScore]')
    node(ax, s, 3.8, 'Засах ажил үүсгэх')
    obj(ax, m, 3.8, 'WorkTask\n[todo, sourceType=audit_run]', w=3.4)
    node(ax, m, 2.95, 'Засаж дуусгах (хариуцагч)', h=0.5)
    obj(ax, m, 2.15, 'WorkTask [done, completedAt]', h=0.5, w=3.2)
    node(ax, m, 1.35, 'Баталгаажуулах (менежер)', h=0.5)
    obj(ax, m, 0.55, 'WorkTask [fixSignedOffAt]', h=0.5, w=3.2)
    end(ax, s, 0.55)
    route(ax, [(a, 10.05), (a, 9.71)])
    route(ax, [(a, 9.09), (a, 8.61)], colour='#9a3412')
    route(ax, [(a, 7.99), (a, 7.51)], colour='#9a3412')
    route(ax, [(a + 1.5, 7.2), (s - 1.45, 7.2)], colour='#9a3412')
    route(ax, [(s, 6.89), (s, 6.31)], colour='#9a3412')
    route(ax, [(s, 5.69), (s, 5.21)], colour='#9a3412')
    route(ax, [(s, 4.59), (s, 4.11)], 'оноо < 85%', (s + 0.1, 4.33), colour='#9a3412')
    route(ax, [(s + 1.5, 3.8), (m - 1.7, 3.8)], colour='#9a3412')
    route(ax, [(m, 3.49), (m, 3.2)], colour='#9a3412')
    route(ax, [(m, 2.7), (m, 2.4)], colour='#9a3412')
    route(ax, [(m, 1.9), (m, 1.6)], colour='#9a3412')
    route(ax, [(m, 1.1), (m, 0.8)], colour='#9a3412')
    route(ax, [(m - 1.6, 0.55), (s + 0.17, 0.55)])
    ax.text(0.15, -0.35, 'Тэгш өнцөгт — объект [төлөв]; бор сум — объектын урсгал (object flow).', fontsize=7.6,
            color='#7c2d12')
    save(fig, 'activity_objects.png')


def state_task():
    """WorkTask-ийн төлөвийн диаграмм (task.entity.ts TaskStatus; signOffFix нь зөвхөн audit_run эхтэй, done ажилд)."""
    fig, ax = canvas(13.8, 7.0)
    pos = {'backlog': (1.5, 4.6), 'todo': (4.8, 4.6), 'in_progress': (8.1, 4.6), 'review': (11.4, 4.6),
           'done': (11.4, 1.9), 'signed': (6.9, 1.9)}
    label = {'backlog': 'Backlog\n(төлөвлөөгүй)', 'todo': 'Todo\n(хийх)', 'in_progress': 'In progress\n(хийгдэж буй)',
             'review': 'Review\n(хянуулах)', 'done': 'Done\nentry / completedAt',
             'signed': 'Баталгаажсан\nfixSignedOffAt'}
    for key, (x, y) in pos.items():
        node(ax, x, y, label[key], w=2.3, h=0.95, fc='#eef2ff' if key != 'signed' else '#ecfdf5', rounding=0.3)
    # Нэг эхлэл: status-ийг тусгайлан backlog гэж өгөөгүй бол анхдагч нь todo (task.entity.ts default).
    start(ax, 3.15, 6.75)
    ax.add_patch(Polygon([[3.15, 6.2], [3.45, 5.95], [3.15, 5.7], [2.85, 5.95]], fc='#fef3c7', ec=INK, zorder=2))
    route(ax, [(3.15, 6.6), (3.15, 6.2)])
    route(ax, [(2.85, 5.95), (1.5, 5.95), (1.5, 5.08)], '[status = backlog]', (0.55, 6.08))
    route(ax, [(3.45, 5.95), (4.8, 5.95), (4.8, 5.08)], '[анхдагч: гараар, эсвэл аудит, Gemba, санаанаас]',
          (4.9, 5.5))
    route(ax, [(2.65, 4.6), (3.65, 4.6)], 'төлөвлөх', (2.78, 4.78))
    route(ax, [(5.95, 4.6), (6.95, 4.6)], 'эхлэх', (6.18, 4.78))
    route(ax, [(9.25, 4.6), (10.25, 4.6)], 'хянуулах', (9.32, 4.78))
    route(ax, [(11.4, 4.12), (11.4, 2.38)], 'хянаж дуусгах', (11.5, 3.25))
    route(ax, [(8.1, 4.12), (8.1, 3.2), (10.4, 3.2), (10.4, 2.38)], 'дуусгах', (8.2, 3.32))
    route(ax, [(10.25, 1.9), (8.05, 1.9)], '[sourceType = audit_run]\nsign-off (менежер)', (8.2, 2.08))
    route(ax, [(11.4, 1.42), (11.4, 0.45), (4.5, 0.45), (4.5, 4.12)], 'дахин нээх', (7.6, 0.45), dashed=True)
    end(ax, 13.3, 1.9)
    route(ax, [(12.55, 1.9), (13.13, 1.9)])
    end(ax, 6.9, 0.98)
    route(ax, [(6.9, 1.42), (6.9, 1.15)])
    ax.text(0.2, -0.25, 'Хугацаа хэтэрсэн, done биш ажил өглөөний сануулгад «хоцорсон» бүлгээр орно '
                        '(daily-reminder.service.ts); backlog, done ажилд сануулга очихгүй.', fontsize=7.6, color=GREY)
    save(fig, 'state_task.png')


def analysis_bce():
    """Шинжилгээний класс (boundary–control–entity): control классуудыг дэлгэрэнгүй, entity-г нэрээр нь."""
    fig, ax = canvas(14, 8.4)

    def stereo_box(x, y, kind, name, lines_, w=3.2, fc='#eef2ff'):
        line = 0.22
        h = 0.62 + line * len(lines_) + (0.12 if lines_ else 0)
        ax.add_patch(Rectangle((x, y - h), w, h, fc='white', ec=INK, lw=1, zorder=2))
        ax.add_patch(Rectangle((x, y - 0.62), w, 0.62, fc=fc, ec=INK, lw=1, zorder=2))
        ax.text(x + w / 2, y - 0.2, f'«{kind}»', ha='center', va='center', fontsize=7.4, color=GREY, zorder=3)
        ax.text(x + w / 2, y - 0.43, name, ha='center', va='center', fontsize=8.6, fontweight='bold', zorder=3)
        for i, text in enumerate(lines_):
            ax.text(x + 0.08, y - 0.62 - 0.16 - i * line, text, fontsize=7.3, va='center', zorder=3)
        return (x, y, w, h)

    ax.text(1.7, 8.25, 'Boundary', ha='center', fontsize=9.5, fontweight='bold', color=GREY)
    ax.text(7.0, 8.25, 'Control', ha='center', fontsize=9.5, fontweight='bold', color=GREY)
    ax.text(12.3, 8.25, 'Entity', ha='center', fontsize=9.5, fontweight='bold', color=GREY)
    b1 = stereo_box(0.1, 7.9, 'boundary', 'AuditScreen', ['утас: QR, шалгах хуудас'], fc='#f1f5f9')
    b2 = stereo_box(0.1, 6.2, 'boundary', 'TasksPage', ['вэб: ажил, sign-off'], fc='#f1f5f9')
    b3 = stereo_box(0.1, 4.5, 'boundary', 'MonthlyReportPage', ['вэб: K1–K6, хаалт'], fc='#f1f5f9')
    b4 = stereo_box(0.1, 2.8, 'boundary', 'Цагийн хуваарь (cron)', ['өглөө бүр, сар бүр'], fc='#f1f5f9')
    c0 = stereo_box(5.2, 7.9, 'control', 'Outbox (утас)', [
        '+ keep(write): бичилтийг дараалалд', '+ flush(): дарааллаар, нэг түлхүүрээр',
        '+ signedIn(user): эзэнд нь илгээх'], w=3.6)
    c1 = stereo_box(5.2, 6.35, 'control', 'AuditRecords', [
        '+ createAuditRun(payload, user)', '- scoreFromAnswers(): серверт оноо', '- applyAuditScoreToZone()',
        '- correctiveWorkFor(): < 85% → ажил'], w=3.6)
    c2 = stereo_box(5.2, 4.55, 'control', 'OperationsService', [
        '+ createTask / updateTask(If-Match)', '+ signOffFix(id): гүйцэтгэгч биш', '+ improvementVerification()'],
        w=3.6)
    c3 = stereo_box(5.2, 2.95, 'control', 'DailyReminderService', [
        '+ remind(now): өглөөний сануулга', '- digestsFor(): хоцорсон/өнөөдөр'], w=3.6)
    c4 = stereo_box(5.2, 1.6, 'control', 'MonthlyMeasurements', [
        '+ monthlyMeasurements(): K1–K6', '+ fixClosure(): K4'], w=3.6)
    entities = ['AuditRun', 'AuditTemplate', 'FiveSLayout', 'WorkTask', 'User', 'Notification', 'MonthlyClose']
    eboxes = {}
    for i, name in enumerate(entities):
        eboxes[name] = stereo_box(10.7, 7.9 - i * 1.1, 'entity', name, [], w=3.2, fc=HEAD)
    links = [(b1, c0), (b1, c1), (b2, c2), (b3, c4), (b4, c3)]
    for b, c in links:
        assoc(ax, b, 'r', c, 'l')
    for c, names in ((c0, ['AuditRun']), (c1, ['AuditRun', 'AuditTemplate', 'FiveSLayout', 'WorkTask']),
                     (c2, ['WorkTask', 'Notification']), (c3, ['WorkTask', 'Notification', 'User']),
                     (c4, ['WorkTask', 'MonthlyClose'])):
        for name in names:
            assoc(ax, c, 'r', eboxes[name], 'l', dashed=True)
    assoc(ax, c1, 'b', c2, 't', label='raiseTask')
    save(fig, 'analysis_bce.png')


if __name__ == '__main__':
    class_analysis_clean()
    class_design()
    sequences()
    activity()
    activity_audit()
    activity_objects()
    state_task()
    analysis_bce()
    print('uml ok')
