# Сервер ажиллуулах заавар

Систем ажиллаж эхэлснээс хойш хийх зүйлс. Анх суулгах нь [DEPLOY.md](DEPLOY.md), сэргээх командууд нь
[POSTGRES_BACKUP_RESTORE.md](POSTGRES_BACKUP_RESTORE.md)-д.

Командуудыг төслийн үндсэн хавтаснаас PowerShell-ээр ажиллуулна. Доорх `pp` нь энэ товчлол:

```powershell
function pp { docker compose --env-file .env.production -f docker-compose.prod.yml -p productivity-prod @args }
```

## 0. Домэйн, и-мэйл тавих

Кодод биш, зөвхөн `.env.production`-д бичнэ. Дараалал чухал:

1. **DNS** (cPanel → Zone Editor): дэд домэйнд (жишээ нь `buteemj`) `A` бичлэг нэмж, серверийн нийтийн IP-г заана. Бусад
   бичлэгт хүрэхгүй. Серверийн 80, 443 порт гаднаас нээлттэй байх ёстой.
2. **Домэйн:** `DOMAIN=buteemj.mpo.mn`, `COMPOSE_PROFILES=https,backup`, `BIND_ADDRESS=127.0.0.1`. HTTPS гэрчилгээг
   систем өөрөө авч, сунгана. Нийтийн IP-гүй сервер бол `https`-ийг хасаж, туннель эсвэл байгууллагын proxy ашиглана.
3. **И-мэйл** (cPanel → Email Accounts): `noreply@mpo.mn` хайрцаг үүсгэнэ. **Connect Devices** хэсэгт бичсэн сервер,
   портыг `SMTP_HOST`, `SMTP_PORT`-д, нууц үгийг `SMTP_PASSWORD`-д бичиж, `MAIL_TRANSPORT=smtp` болгоно.
   Нууц үгэнд `$` байвал `$$` гэж, эсвэл бүхэлд нь дан хашилтад (`'...'`) бичнэ.
4. `pp up -d --wait`, дараа нь туршилтын и-мэйл илгээнэ. Алдаа гарвал аль тохиргоог шалгахыг хэлнэ:

   ```powershell
   pp exec backend node dist/cli/mail-test таны@хаяг.mn
   ```

## 1. Тогтмол шалгах

| Хэзээ | Юу | Яаж |
|---|---|---|
| Өдөр бүр өөрөө | Нөөц сэргээгдэж байгаа эсэх | `backups/last-check.txt`; алдаа нь `ALERT_WEBHOOK_URL` руу очно |
| Минут бүр өөрөө | Backend хариулж байгаа эсэх | `watchdog` мөн тэр хаяг руу мэдэгдэнэ |
| 7 хоногт | Дискний зай, контейнерийн төлөв | `docker system df`, `pp ps` |
| Сард | Нөөцийн хоёр дахь хуулбар үнэхээр байгаа эсэх | `BACKUP_COPY_DIR`-ийн хавтсыг өөрийг нь нээж харна |

`ALERT_WEBHOOK_URL` хоосон бол анхааруулга зөвхөн логт бичигдэж, хэнд ч очихгүй. Серверийн машин өөрөө унтарвал
`watchdog` ч унтарна: гаднаас `/api/health`-ийг шалгадаг үйлчилгээ тусад нь хэрэгтэй.

## 2. Шинэ хувилбар гаргах

1. Нөөцөө яг одоо авч, сэргээгдэхийг нь шалгана (`backup` profile асаалттай байх ёстой):

   ```powershell
   pp exec backup /backup.sh
   ```

   ```powershell
   pp exec backup-check sh /usr/local/bin/verify-backup.sh
   ```

2. Одоогийн хувилбарыг хадгална. Буцах шаардлага гарвал энэ хэрэг болно:

   ```powershell
   docker tag productivity-prod-backend productivity-prod-backend:previous
   ```

   ```powershell
   docker tag productivity-prod-admin-web productivity-prod-admin-web:previous
   ```

3. Шинэ кодоо татаад угсарч, асаана. Өгөгдлийн сангийн өөрчлөлт асахдаа өөрөө хийгдэнэ:

   ```powershell
   pp build
   ```

   ```powershell
   pp up -d --wait
   ```

4. Нэвтэрч, нэг ажил нээж үзнэ. `/api/version` шинэ хувилбарыг харуулна.

### Буцаах

```powershell
docker tag productivity-prod-backend:previous productivity-prod-backend
```

```powershell
docker tag productivity-prod-admin-web:previous productivity-prod-admin-web
```

```powershell
pp up -d --no-build --wait
```

Энэ нь зөвхөн програмыг буцаана, өгөгдлийн санг биш. Шинэ хувилбарын migration багана, хүснэгт нэмсэн төдий бол хуучин
програм түүн дээр ажиллана. Багана устгасан, утга хувиргасан бол 1-р алхмын нөөцийг сэргээх хэрэгтэй бөгөөд түүнээс
хойших бичлэг алдагдана. Тиймээс гаргахын өмнө `backend/src/migrations`-ийн шинэ файлуудыг харна.

## 3. Эвдэрсэн үед

Эхлээд `pp ps`, дараа нь `pp logs --tail 100 backend`.

| Шинж | Магадлалтай шалтгаан | Хийх зүйл |
|---|---|---|
| Вэб нээгдэхгүй | Машин, сүлжээ, домэйн | Сервер дээрээс өөрөөс нь нээж үзнэ. Нээгдвэл асуудал гадна талд. |
| Вэб нээгдэнэ, нэвтрэхэд алдаа | Backend унасан | `pp logs --tail 100 backend`, `pp restart backend` |
| `/api/health` 503 | Өгөгдлийн сан | `pp logs --tail 100 postgres`; диск дүүрсэн эсэх |
| Backend асаад л унтарна | `.env.production`-ийн утга, migration | Логийн эхний алдаанд аль тохиргоо болохыг бичдэг |
| Зураг нээгдэхгүй | Файлын хадгалалт | Вэбээс **Тохиргоо → Файлуудыг шалгах** |
| Нэг байгууллага л нэвтэрч чадахгүй | Түр хаагдсан | Доорх §4-ийн `list` |

Хэрэглэгч алдааны дугаар хэлбэл түүгээр нь логоос хайна: `pp logs backend | Select-String "<дугаар>"`.

## 4. Байгууллагууд

```powershell
pp exec backend node dist/cli/organizations list
```

`suspend <id>` хаана, `resume <id>` нээнэ. Өгөгдөл устахгүй.

`owner <id> <и-мэйл>` нь тухайн байгууллагын идэвхтэй ажилтныг «Байгууллагын админ» болгоно. Энэ эрхийг вэбээс хэн ч
олгож чадахгүй тул админ нь ажлаас гарсан, эсвэл хандах боломжгүй болсон үед хэрэглэнэ. Хүсэлт үнэхээр тэр
байгууллагаас ирснийг өөр замаар баталгаажуулсны дараа л хийнэ. Өмнөх нь «Админ» болох бөгөөд шинэ админ түүнийг
хаах, эрхийг нь өөрчлөх боломжтой. Солилт тухайн байгууллагын «Үйлдлийн түүх»-эд бичигдэнэ:

```powershell
pp exec backend node dist/cli/organizations owner <id> <и-мэйл>
```

## 5. Нууц мэдээлэл алдагдсан үед

1. `.env.production`-ийн `JWT_SECRET`, `JWT_REFRESH_SECRET`-ийг шинээр үүсгэж `pp up -d backend`. Бүх хүн дахин нэвтэрнэ.
2. `DB_PASSWORD`-ийг солих бол PostgreSQL дотор ч солино: файлд дангаар нь өөрчилбөл backend холбогдож чадахгүй.
3. SMTP, `ALERT_WEBHOOK_URL`-ийн түлхүүрийг тухайн үйлчилгээн дээр нь солино.
