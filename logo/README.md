# Bilimdan.uz — logotip fayllari

Tanlangan yo'nalish: **2c — Qadamlar + uchqun**.

## Fayllar

| Fayl | Qachon ishlatiladi |
|---|---|
| `bilimdan-mark-color.svg` | Asosiy belgi, shaffof fon. Oq/och fonlarda. |
| `bilimdan-mark-white.svg` | To'q fonlar uchun (oq + oltin nuqta). |
| `bilimdan-mark-mono.svg` | Bir rangli bosma, faks, muhr, gravyura. |
| `bilimdan-icon-dark.svg` | Ilova ikonkasi — to'q yashil konteyner. **Asosiy ikonka.** |
| `bilimdan-icon-light.svg` | Ilova ikonkasi — oq konteyner (to'q fonli joylar uchun). |
| `bilimdan-favicon.svg` | 16–32px uchun optimallashtirilgan (yo'g'onroq ustunlar). |
| `bilimdan-lockup-light.svg` | Gorizontal: belgi + "Bilimdan.uz" + tagline, och fon. |
| `bilimdan-lockup-dark.svg` | Xuddi shu, to'q yashil fonli. |
| `bilimdan-lockup-mono.svg` | Bir rangli gorizontal lockup. |

## Ranglar

| Vazifa | HEX |
|---|---|
| To'q yashil (asosiy) | `#0B3D2C` |
| O'rta yashil | `#15803D` |
| Brend yashil | `#22C55E` |
| Oltin (urg'u) | `#C9A227` |
| Oltin, to'q fonda | `#D8C77E` |
| Yashil, to'q fonda | `#4ADE80` |

## Shriftlar

- Wordmark — **Sora** 800, letter-spacing `-0.03em`
- Tagline — **Manrope** 700, letter-spacing `0.2em`, katta harflar

Ikkisi ham Google Fonts'da bepul.

> **Muhim:** lockup fayllaridagi matn hozir *live text* — ya'ni ochgan kompyuterda
> Sora/Manrope o'rnatilmagan bo'lsa, tizim shriftiga tushadi. Bosmaga yoki
> tashqi tarqatishga bersangiz, matnni vektorga aylantiring (Figma/Illustrator:
> *Text → Outline / Create Outlines*), yoki belgini alohida `mark` fayl bilan
> ishlating va matnni o'zingizning dizayn faylingizda yozing.

## Ishlatish qoidalari

- **Bo'sh joy (clear space):** belgi atrofida eng past ustun kengligi (≈26 birlik) qadar bo'sh joy qoldiring.
- **Minimal o'lcham:** belgi 20px, lockup 130px kenglikdan kichik bo'lmasin. 24px'dan kichikda `favicon` faylini ishlating.
- **Oltin nuqta** hech qachon olib tashlanmaydi — u belgining asosiy urg'usi.
- Belgini cho'zmang, aylantirmang, soya/gradient qo'shmang, ranglarni almashtirmang.
- To'q rasm ustida ishlatilsa — `mark-white` yoki `icon-dark` variantidan foydalaning.

## HTML'da favicon

```html
<link rel="icon" type="image/svg+xml" href="/logo/bilimdan-favicon.svg">
<link rel="apple-touch-icon" href="/logo/bilimdan-icon-dark.svg">
```

PNG kerak bo'lsa (ba'zi eski brauzerlar va Android uchun): SVG'ni 512×512,
192×192, 180×180, 32×32 o'lchamlarda eksport qiling.
