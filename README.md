# 探索者アーカイブ

WindowsとmacOS向けのローカルキャラクターシート管理アプリです。クトゥルフ神話TRPGの6版・7版、エモクロアTRPG、シノビガミに対応します。

## ダウンロード

お使いのPCに合うファイルを [GitHub Releases](https://github.com/kuretoshi/investigator-archive/releases/latest) からダウンロードします。

| OS | 配布ファイル |
| --- | --- |
| Windows 64ビット | `InvestigatorArchive.exe` |
| macOS 13以降・Appleシリコン | `InvestigatorArchive-mac-arm64.zip` |
| macOS 13以降・Intel | `InvestigatorArchive-mac-x64.zip` |

## Windowsでの起動

Windows 64ビットのPCで `InvestigatorArchive.exe` をダブルクリックすると、探索者アーカイブのウィンドウが開きます。配布用EXEには実行環境を同梱しています。対応サイトの編集画面を使う機能では、Microsoft EdgeまたはGoogle Chromeを連携用に開きます。

シートはEXEと同じフォルダーの `data/characters.json` に保存されます。以前このフォルダーで作成したシートも、そのまま開けます。別のPCに移すときは、EXEと `data` フォルダーを一緒に移してください。直前の保存内容は `data/characters.previous.json` に残ります。アプリの「バックアップ」から全件をJSONで書き出せます。「取り込む」でそのJSONを選ぶと、内容を確認してライブラリーに追加できます。

## MacBookでの起動

Macのメニューで「このMacについて」を開きます。「チップ」がAppleの場合は `arm64`、「プロセッサ」がIntelの場合は `x64` を選びます。ZIPを展開し、`InvestigatorArchive.app` を開きます。「アプリケーション」フォルダーに移して使えます。

配布版はアドホック署名で、Appleの公証は未取得です。macOSが起動を止めた場合は、配布元を確認してAppleの手順を参照してください。ソースからMac上でアプリを作成することもできます。 [Appleの起動手順](https://support.apple.com/ja-jp/guide/mac-help/mh40616/mac)

Windowsのシートを移すには、Windows版の「バックアップ」でJSONを保存し、Mac版の「取り込む」でそのJSONを選びます。Macでの保存先は `~/Library/Application Support/InvestigatorArchive/data/characters.json` です。

### MacBookでソースからビルド

1. リポジトリの「Code」から「Download ZIP」を選んで展開します。
2. Node.js 22 LTS（22.12以降）を入れます。ダウンロード画面でmacOS用を選びます。 [Node.js公式ダウンロード](https://nodejs.org/en/download)
3. Macのターミナルで、展開したフォルダーに移動し、以下を実行します。

```sh
npm ci
npm run build:mac
```

ビルドが終わると、Appleシリコンでは `dist/mac-arm64/InvestigatorArchive.app`、Intelでは `dist/mac/InvestigatorArchive.app` ができます。Finderでダブルクリックして開きます。「アプリケーション」フォルダーに移して使えます。アプリの作成時には、個人利用向けのアドホック署名を設定しています。 [electron-builderのMacビルド資料](https://www.electron.build/docs/mac/)

## 開発・ビルド

Windowsでの開発は `npm.cmd ci` と `npm.cmd start`、Macでは `npm ci` と `npm start` です。Windows用EXEの作成は `npm.cmd run build:win`、Mac用アプリの作成は `npm run build:mac` です。実行時のデータは、配布用ビルドと別の場所に保存されます。

## 取り込み

| サービス | 対応するデータ |
| --- | --- |
| いあきゃら | 公開シートURL、「ファイルに出力」のTXT、ココフォリア駒JSON |
| キャラクター保管所 | 6版・7版の公開シートURL、公開シートのJSON、テキスト出力 |
| Charaeno | 公開シートURL、要約JSON、ココフォリア駒JSON |
| キャラッシュ | エモクロアTRPGの公開シートURL、JSON・JSON＋画像ZIP、ココフォリア駒JSON |
| キャラクターシート倉庫 | シノビガミの公開シートURL、倉庫形式JSON、ココフォリア駒JSON |

駒JSONには、シートの出力設定で駒に含めた項目が入ります。版がデータに含まれない場合は、取り込み画面で6版・7版を選べます。プロフィールや所持品を取り込みたい場合は、公開シートURLまたはサイトのシートデータを使ってください。

## 出力

1. アプリで探索者を開き、「出力」で送り先を選びます。
2. ココフォリアの場合は「駒をコピー」を押し、ルームの盤面に貼り付けます。Windowsでは `Ctrl+V`、Macでは `⌘V` を使います。能力値とステータス、技能判定のチャットパレットを含む駒を作れます。 [ココフォリア Clipboard API](https://docs.ccfolia.com/developer-api/clipboard-api)
3. キャラクター保管所の場合は「連携ブラウザーを開く」を押します。作成フォームにデータが入ったら、公開範囲と内容を確認してサイトの「新規保存」を押します。 [キャラクター保管所の説明書](https://www.vampire-blood.net/1022.html)
4. いあきゃらの場合は連携用ブラウザーを開きます。サイト側で同じ版の空のシートを作り、編集画面を表示してから、アプリの「編集画面に反映」を押します。編集画面で内容を確認して保存します。 [いあきゃら](https://iachara.com/)
5. Charaenoの場合は連携用ブラウザーでログインします。新規作成画面への自動反映が行われなかった場合は、アプリの「編集画面に反映」を押します。新規作成フォームで内容を確認して保存します。 [Charaeno](https://charaeno.com/)
6. エモクロアTRPGは「キャラッシュ用JSONを保存」を選びます。キャラッシュにログインし、キャラクター一覧の歯車から「インポート」を開いて、そのJSONを選びます。参照URLにキャラッシュのシートが設定されている場合は、既存シート向けのJSONも選べます。 [キャラッシュの開発者向け資料](https://charash.jp/developers)
7. シノビガミは「連携ブラウザーを開く」で、キャラクターシート倉庫の新規作成フォームにデータを入力できます。秘匿項目を連携する場合は、出力画面で明示的に選び、サイトの秘匿情報設定と公開範囲を確認して登録します。倉庫形式JSONをローカルに保存することもできます。 [キャラクターシート倉庫](https://character-sheets.appspot.com/shinobigami/)

サイトごとに自動計算する項目や技能分類が異なります。元の取り込みデータはローカルに保持されます。出力前に共通項目の値を確認してください。背景・メモは出力画面で選択できます。秘匿メモとファイルとして登録した立ち絵は、このアプリの保存ファイルとバックアップに含まれます。

公開シートの読み込みにはインターネット接続が必要です。URLで取得できないときは、サイトで出したTXTや駒JSONを取り込めます。CharaenoのURL取り込みは公開要約APIを利用します。 [Charaenoの開発者向け資料](https://gist.github.com/ysakasin/567e44da06fe879a36536b0ee2049b9a) [キャラクター保管所のJSON読み込み仕様](https://charasheet.vampire-blood.net/help/webif)

## 変換テスト

`npm.cmd test` で、各システムの変換、TXT・ZIPの読み込み、ココフォリア駒データと秘匿メモの扱いを確認できます。

## エモクロアTRPG・シノビガミの編集

- エモクロアTRPGのシートでは、能力値、技能レベル・専門分野、共鳴感情、残響を編集できます。HPとMPは能力値から計算でき、シートで上書きできます。ココフォリア向けの共鳴判定は、ルームで「強度」パラメータをシーンに合わせて設定して使います。 [エモクロアTRPG公式ルールブック](https://emoklore.dicetous.com/rulebook/rulebook-player/)
- シノビガミの特技表では、特技をクリックして習得状態を切り替えます。ギャップと生命力喪失、習得特技の使用可否を反映した目標値が表示されます。ココフォリア駒には公開特技に基づくSG判定と分野別の生命力が入ります。 [シノビガミ公式ダウンロード](https://bouken.jp/pd/sg/download.html) [BCDice シノビガミ](https://github.com/bcdice/BCDice/blob/master/lib/bcdice/game_system/ShinobiGami.rb)
