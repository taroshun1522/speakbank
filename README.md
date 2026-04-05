# SpeakBank

English speaking practice PWA.

## Setup

```bash
# 1. Clone
git clone https://github.com/taroshun1522/speakbank.git
cd speakbank

# 2. Install
npm install

# 3. Set API key
cp .env.local.example .env.local
# → .env.local を開いて ANTHROPIC_API_KEY を設定

# 4. Run locally
npm run dev
# → http://localhost:3000

# 5. Deploy to Vercel
# vercel.com でこのリポジトリをインポート
# Environment Variables に ANTHROPIC_API_KEY を設定
```

## スマホでホーム画面に追加

1. Vercelデプロイ後、iPhoneのSafariでURLを開く
2. 下部の共有ボタン → 「ホーム画面に追加」
3. アイコンが追加されてアプリのように使える
