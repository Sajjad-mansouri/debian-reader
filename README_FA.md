# FarsiTech Reader برای Debian و Linux

## نسخه AppImage (پیشنهادی)
فایل AppImage برای معماری x86_64 از طریق GitHub Actions ساخته می‌شود:
1. پروژه را در GitHub قرار دهید.
2. از تب Actions، گردش کار **Build Linux AppImage** را اجرا کنید.
3. پس از موفقیت، Artifact با نام `FarsiTech-Reader-AppImage-x86_64` را دانلود کنید.
4. اجازه اجرا بدهید و اجرا کنید:
   ```bash
   chmod +x FarsiTechReader-x86_64.AppImage
   ./FarsiTechReader-x86_64.AppImage
   ```
در Debian 12 اگر FUSE 2 نصب نیست:
   ```bash
   sudo apt update
   sudo apt install libfuse2
   ```

## ساخت محلی AppImage
نیازمند Debian/Ubuntu x86_64، Python 3، venv، curl و libfuse2 است:
```bash
sudo apt update
sudo apt install -y python3 python3-venv python3-pip curl libfuse2
./build-appimage.sh
```
خروجی: `FarsiTechReader-x86_64.AppImage`

## اجرای نسخه سورس
```bash
sudo apt install -y python3 python3-venv python3-pip
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python app/main.py
```

## بهینه‌سازی‌ها
- پیمایش فولدرها فقط هنگام باز کردن هر شاخه انجام می‌شود (lazy loading).
- خواندن فایل‌ها و اسکن شاخه‌ها در ThreadPool انجام می‌شود تا رابط کاربری مسدود نشود.
- وضعیت مطالعه به‌صورت تجمیعی و با ذخیره اتمیک نوشته می‌شود، نه در هر tick تایمر.
- فایل جدیدی که کاربر انتخاب می‌کند، نتیجه خواندن فایل قبلی را نادیده می‌گیرد.
- موقعیت خواندن و Progress برای هر سند مستقل ذخیره می‌شود.

## داده‌های کاربر
مسیر فولدرهای Import شده و Progress در:
`~/.local/share/farsitech-reader/state.json`
ذخیره می‌شود. فایل‌های اصلی جابه‌جا یا کپی نمی‌شوند.
