# Voxel-Lab 🧊✨

> **AI 画像生成から 3D ボクセルモデル & Blockbench（.bbmodel）プロジェクトを一括生成するフルスタック Web アプリ**

![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)
![Author: haruka__apps](https://img.shields.io/badge/Author-haruka__apps-purple.svg)
![Framework: Next.js](https://img.shields.io/badge/Framework-Next.js%2014-black.svg)
![Graphics: Three.js](https://img.shields.io/badge/Graphics-Three.js-green.svg)

`Voxel-Lab` は、テキストプロンプトや 2D 画像から **直交 3 面図スプライトシート** を AI 生成し、ブラウザ上で一瞬で高精細な **3D ボクセルモデル** へ変換・閲覧・エクスポートできるオープンソースツールです。

生成されたモデルは、標準的な **`.GLB`** 形式に加え、レトロゲーム開発の標準ツールである **Blockbench（`.bbmodel`）** フォーマット（カラーテクスチャ完全埋め込み）として直接ダウンロードできます。

---

## ✨ 主な機能

- 🎨 **Google 最新 AI による 3 面図一元生成**
  - `google/gemini-3.1-flash-image` (Nano Banana 2) を採用し、テキストプロンプトから直交 3 アングル（正面・側面・上面）をピタリと揃えた 16:9 スプライトシートを自動生成。
- 📐 **Sub-pixel 数学アライメント補正（Auto-Alignment Engine）**
  - AI 画像特有の「正面と側面の高さ・ベースラインの微小なズレ」を、バックエンドでバウンディングボックス解析を行い 100% 自動正規化。
- ⚡ **60FPS 爆速 3D ビューワー（Three.js InstancedMesh + Interior Culling）**
  - 内部に埋もれたボクセルを自動中空化（70% 削減）し、`InstancedMesh` により数万ボクセルでもぬるぬる快適動作。
- 📦 **Blockbench（.bbmodel）＆ .GLB 直出しエクスポート**
  - **Blockbench（`.bbmodel`）**: 独自生成した Base64 カラーパレットテクスチャアトラスを埋め込み、Blockbench で開いた瞬間に鮮やかな着色済みモデルとして編集可能。
  - **`.GLB`**: Blender、Unity、Unreal Engine、Roblox へそのまま持ち込める標準 3D バイナリ。
- 🎛️ **ワンタップ解像度切替（32x32 / 64x64 / 128x128）**
  - ドット絵風レトロサイズから、超高精細ボクセルまでワンタップで調整可能。

---

## 🚀 クイックスタート

### 必須環境
- Node.js 18.x 以上
- OpenRouter API キー (`google/gemini-3.1-flash-image` 利用のため)

### 1. リポジトリのクローン
```bash
git clone https://github.com/harukaappscreate/Voxel-Lab.git
cd Voxel-Lab
```

### 2. 依存パッケージのインストール
```bash
npm install
# または yarn install / pnpm install
```

### 3. 環境変数の設定
`apps/web/.env.example` をコピーして `apps/web/.env` を作成し、OpenRouter API キーを設定してください。

```bash
cp apps/web/.env.example apps/web/.env
```

`apps/web/.env` の中身：
```env
OPENROUTER_API_KEY=your_openrouter_api_key_here
OPENROUTER_IMAGE_MODEL=google/gemini-3.1-flash-image
```

### 4. 開発サーバーの起動
`apps/web` ディレクトリに移動して開発サーバーを起動します。
```bash
cd apps/web
npm run dev
```

ブラウザで `http://localhost:3000` を開きます。

---

## 🎮 使い方

1. **AI 生成モーダル**
   - オブジェクト説明欄に例：`red sports car` や `battle robot mech` などのプロンプトを入力し、「Generate 3 Views」をクリックします。

2. **自動アライメント & クロップ**
   - 生成されたスプライトシートから 正面・側面・上面 が自動検出され、数学的アライメント補正が適用されます。
3. **ボクセル 3D モデルの構築**
   - 解像度（32 / 64 / 128）を選択し、「Generate Voxel Model」をクリックします。
4. **エクスポート**
   - 画面右下の **`Download .GLB`** または **`Download .bbmodel (Blockbench)`** を押してファイルを入手します。

---

## 📂 プロジェクト構造

```text
voxel-lab/
├── apps/
│   └── web/
│       ├── src/
│       │   ├── app/
│       │   │   ├── api/
│       │   │   │   ├── generate-view-images/  # AI 3面図生成 API
│       │   │   │   └── generate-voxels/       # 数学アライメント & ボクセル生成 API
│       │   │   └── page.tsx                   # メイン UI 画面
│       │   └── components/
│       │       └── VoxelCanvas.tsx             # 60FPS Three.js & .bbmodel エクスポート
│       └── .env.example
├── LICENSE                                     # MIT License
└── README.md
```

---

## 👤 作者

**haruka_apps**
- GitHub: [@harukaappscreate](https://github.com/harukaappscreate)

---

## 📜 ライセンス

このプロジェクトは [MIT ライセンス](LICENSE) のもとで公開されています。商用・個人利用を問わず自由にご利用いただけます。
