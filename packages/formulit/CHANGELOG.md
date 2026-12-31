# 変更履歴

このパッケージ（`@hidemikimura/formulit`）の主な変更を記録します。書式は [Keep a Changelog](https://keepachangelog.com/ja/1.1.0/) に、バージョンは [セマンティック バージョニング](https://semver.org/lang/ja/) に従います（1.0.0 までは、マイナーバージョンの更新で API が変わることがあります）。

## [0.5.5] - 2026-12-31

### 修正

- コードブロックの中で **Shift+Enter** を押すと `<br>` が入り（Safari のエンジンの自動テストではブロックが分かれ）、続きの行がつながって保存されたり、そのあと ```` ``` ```` + Enter や末尾での Enter 3 回でブロックを出られなくなったりしていた。文字の改行を入れるようにした。Shift+Enter ではブロックを閉じないので、最後の行の ```` ``` ```` を文字として残したまま次の行へ進める。1 回の「元に戻す」で押す前に戻る。コードブロックの外の Shift+Enter（段落内改行）は変わらない。
- `<br>` の混ざったコードブロック（読み込んだ HTML など）で、Enter で行がつながる、ブロックを閉じられない、Shift+Tab が効かない、「コードブロックを解除」で行がつながる問題を修正。
- 空のコードブロックで Enter を 3 回押しても、ブロックを抜けられなかった。
- 段落内改行（`<br>`）の 2 行目以降の行で ```` ``` ```` / ```` ```言語名 ```` を入力しても（例:「aaa」Shift+Enter「```` ``` ````」Enter）、コードブロックに変換されなかった。前の行と後ろの行は、それぞれ別の段落に残す。0.5.4 の変更履歴には「途中の行で」変換すると書いたが、0.5.4 で変換されるのは段落の先頭の行だけだった。
- ```` ``` ```` + 空白でコードブロックにしたときも、1 回の「元に戻す」で ```` ``` ```` の行に戻る。

### 動作確認

- Chromium・Firefox・WebKit で自動テスト 118 項目（1 項目を追加）と formulit-markdown の 76 項目（11 項目を追加）に合格。

## [0.5.4] - 2026-12-31

### 追加

- インラインコードの末尾で **→** を押すと、コードの外に出る（文字は飛ばさない）。続けて入力した文字は普通の文字になる。
- コードブロックの最後の行に ```` ``` ```` と書いて **Enter** を押すと、ブロックを閉じて次に空の段落を作る（末尾で Enter を 3 回押す方法もそのまま使える）。

### 変更

- 見出しの先頭で Enter を押したとき、空の見出しではなく、書式のない空の段落を上に作る。

### 修正

- `` `文字` `` や `**文字**` を閉じた直後に日本語入力で続けると、文字が装飾の中に入っていた。
- 段落内改行（`<br>`）のある段落の途中の行で ```` ``` ```` を入力すると、Enter では変換されず、空白では後ろの行までコードブロックに入っていた。後ろの行は次の段落に分けるようにした。

### 動作確認

- Chromium・Firefox・WebKit で自動テスト 117 項目と formulit-markdown の 65 項目（コードの外へ出る操作など 6 項目を追加。日本語入力は、Chromium では IME 入力を再現、Firefox・WebKit では疑似的なイベントで確認）に合格。

## [0.5.3] - 2026-11-14

### 追加

- 行が ```` ``` ```` / ```` ```言語名 ```` だけのときに **Enter** を押すとコードブロックになる（GitHub・Typora と同じ。これまでは空白のときだけ）。1 回の「元に戻す」で ```` ``` ```` の行に戻る。

### 修正

- 日本語入力（IME）をオンにしたまま入力すると、Markdown 風の入力変換が働かなかった（`` `あいうえお` `` を確定してもインラインコードにならない、```` ``` ```` の後の全角空白でコードブロックにならない など）。確定したときにも変換し、全角の `｀` を `` ` ``、全角空白を空白として扱うようにした。全角の `＊` `＿` `～` は普通の文でも使うので、これまでどおり変換しない。`<formulit-markdown>` にも効く。

### 動作確認

- Chromium・Firefox・WebKit で自動テスト 117 項目と formulit-markdown の 59 項目（日本語入力での入力変換 3 項目、```` ``` ```` + Enter 2 項目を追加。Chromium では実際の IME 入力を再現）に合格。

## [0.5.2] - 2026-11-08

### 追加

- CSS 変数 `--formulit-toolbar-top`：スクロールしたときにツールバーが止まる位置（既定 0）。固定ヘッダーのあるページでは、ヘッダーの高さを指定するとツールバーがヘッダーの下に潜り込まない（例: `formulit-editor { --formulit-toolbar-top: 56px; }`）。全画面表示では 0 に戻る。

### 動作確認

- Chromium・Firefox・WebKit で自動テスト 117 項目（ツールバーの固定位置 1 項目を追加）と formulit-markdown の 54 項目に合格。

## [0.5.1] - 2026-10-30

### 追加

- ツールバー項目 `listIndent` / `listOutdent`：リストの中だけで動くインデント・インデント解除（リストの外では押せない。段落の字下げはしない）。

### 動作確認

- Chromium・Firefox・WebKit で自動テスト 116 項目と formulit-markdown の 54 項目に合格。

## [0.5.0] - 2026-10-30

### 追加

- リストの項目で **Tab で入れ子**（一つ上の項目の子リストへ）、**Shift+Tab で一段戻す**。複数の項目を選んでまとめて動かせる。戻すときは後ろの項目を子にして順序を保つ。ToDo リストは ToDo のまま入れ子になる。項目の中の表のセルでは、これまでどおり表のセル移動。
- `indentListItems(editor)` / `outdentListItems(editor)`：上と同じ操作（独自プラグイン用）。

### 修正

- ツールバーの「インデント」「インデント解除」をリストの中で使うと、`<ul>` の直下に `<ul>` が入る正しくない HTML になっていた（ブラウザの indent の動作）。項目の中に子リストを作る正しい形にした。

### 動作確認

- Chromium・Firefox・WebKit で自動テスト 116 項目（リストの入れ子 1 項目を追加）と formulit-markdown の 53 項目に合格。

## [0.4.0] - 2026-10-28

### 追加

- **ダークモード**：ツールバー・ドロップダウン・ダイアログ・本文の補助表示（プレースホルダー・表の枠・変数の表示・検索の強調など）にダークの配色を追加。既定ではページの `color-scheme` に従う（`color-scheme: light dark` のページなら OS の設定で切り替わり、指定のないページは従来どおりライト）。
- `theme` 属性・プロパティ：`light` / `dark` で配色を固定。
- CSS 変数 `--formulit-surface`・`--formulit-text`・`--formulit-muted`・`--formulit-accent`。

### 変更

- UI の固定色を CSS 変数にまとめた（`light-dark()` に対応していないブラウザではライトの配色）。

### 動作確認

- Chromium・Firefox・WebKit で自動テスト 115 項目（ダークモード 4 項目を追加）と formulit-markdown の 48 項目に合格。

## [0.3.0] - 2026-10-03

### 変更

- 差し込み変数を、エディタの中では**変数名**（`{{ 商品名 }}`）で表示するようにした。`value` / `getHTML()` / ソース表示 / フォームの値では、これまでどおり変数値の文字列（`{{ product_name }}`）になる。
  - 読み込んだ本文のうち、`variables` にある変数の書式に一致する部分も変数名で表示する（一覧に無い変数・コードの中・属性値はそのまま）。本文の後に `variables` を設定した場合も表示が切り替わり、変更扱いにはならない。
  - 表示は編集中だけの要素で、書き出し時は元の文字列に戻る（変数に触れていなければ原文のまま）。

### 追加

- `data-formulit-text` 属性（`TEXT_ATTR`）：この属性を持つ要素は、書き出し時に要素ごと属性値の文字列に置き換わる（独自プラグインで「編集中だけの表示」を作る用）。
- プラグインの `prepare(root, editor)` に editor を渡すようにした。プラグインに `updated(editor, changedProperties)` を追加（エディタのプロパティ変更時に呼ばれる）。

### 動作確認

- Chromium・Firefox・WebKit で自動テスト 111 項目（差し込み変数の表示と書き出し 3 項目を追加）と formulit-markdown の 48 項目に合格。

## [0.2.1] - 2026-09-28

### 修正

- エディタ（`<formulit-editor>` / `<formulit-markdown>`）を Lit コンポーネントなどの**シャドウ DOM の中**に置くと、選択範囲を使う機能が動かなかった不具合を修正。`document.getSelection()` は Chrome・Safari でシャドウ DOM の中の選択を返さないため、`ShadowRoot#getSelection()`（Chromium）と `Selection#getComposedRanges()`（Safari・Firefox）で取得するようにした。
  - 影響していた機能：選択範囲へのリンク・書式、カーソル位置の判定（スラッシュコマンド・差し込み変数・ツールバーの状態表示など）、ダイアログを開いたあとの選択の復元、元に戻したときのカーソル位置、画像のドロップ位置、Markdown 版の選択範囲のコピー（`getSelectionMarkdown()`）。
- 元に戻したとき、カーソルが編集した位置ではなく段落の先頭などに戻ることがあった不具合を修正（編集を始める直前のカーソル位置を覚えるようにした）。

### 追加

- `getSelectionRange(node)` / `setSelectionRange(range, node)` / `activeElementOf(node)` / `caretRangeAt(x, y, node)`：シャドウ DOM の中でも使える選択範囲の取得・設定（独自プラグイン用）。

### 動作確認

- Chromium・Firefox・WebKit で自動テスト 108 項目（シャドウ DOM の中での操作 5 項目・元に戻すの 1 項目を追加）と formulit-markdown の 47 項目に合格。

## [0.2.0] - 2026-09-28

### 追加

- 継承して別の形式のエディタを作るための口（`@hidemikimura/formulit-markdown` が使用）。
  - `defaultToolbar`：`toolbar` を設定しないときのツールバー。継承した要素で差し替えられる。
  - `setNodeData(node, data)` / `getNodeData(node)` / `isNodeUnchanged(node)`：ノードに付加情報を持たせ、読み込み後に変更されたかを調べる（元に戻す・やり直しでも引き継がれる）。
  - 読み込み処理 `_loadContent(text)` を差し替えられるようにした。
- 編集領域の既定のスタイルが `<formulit-markdown>` にも効くようにした。

### 修正

- 入力変換（`` `code` ``・`**太字**` など）の直後に Enter を押すと、次の行にも装飾が持ち越されていた不具合を修正。
- 箇条書きのすぐ後の段落で `[] ` と入力（または ToDo ボタン）すると、前の箇条書きとつながって全体が ToDo になっていた不具合を修正。カーソルのある段落だけが ToDo になる。

### その他

- リポジトリを npm workspaces に分けた（`packages/formulit`・`packages/formulit-markdown`）。パッケージの中身と使い方は変わらない。

### 動作確認

- Chromium・Firefox・WebKit で自動テスト 102 項目に合格（上の 2 件の修正のテストを追加）。

## [0.1.1] - 2026-09-27

### 修正

- ページに付ける前に設定した `value` が、接続時に空で上書きされていた不具合を修正しました。`document.createElement('formulit-editor')` の直後に `value` を設定した場合や、Lit のテンプレートで `.value=${…}` を渡した場合（初回の描画・条件付きの描画）に、内容が空になっていました。
- 要素の定義（`import`）より前に設定した `value` と `imageUploader` が無視されていた不具合を修正しました。
- 接続前に設定した `value` は、子要素（`<script type="text/html">` など）の初期値より優先するようにしました。`form.reset()` でもその値に戻ります。

### 動作確認

- Chromium・Firefox・WebKit で自動テスト 100 項目に合格（接続前の設定・Lit からの利用のテストを 5 項目追加）。

## [0.1.0] - 2026-09-25

最初の公開版です。npm のパッケージ名は `@hidemikimura/formulit`（`npm install @hidemikimura/formulit lit`、`import '@hidemikimura/formulit'`）です。

### 追加

- **`<formulit-editor>`**: Lit 3 製のカスタム要素。ビルド不要の ES モジュールで、フォームにそのまま入ります（Form-associated Custom Element、`name` で送信、`reset` で初期値に戻る）。
- **手書き HTML の保持**
  - class・style・data-*・独自要素・コメント・空要素・iframe などを削らずに編集。
  - 未編集なら読み込んだ文字列を 1 文字も変えずに返し、編集後も触っていない部分は原文のまま返す（部分的な原文保持）。
  - 危険な部分（script・on* 属性・javascript: URL）だけを除去（`sanitize="none"` で除去しない）。
  - 初期値は `<script type="text/html">` で原文そのまま渡せる。
- **書式**: 見出し・スタイル（クラス適用）・フォント・文字サイズ・行間・文字色・背景色・太字などのインライン書式・配置・インデント・引用・書式のコピー・大文字小文字の変換・特殊文字と絵文字・書式のクリア。
- **リスト**: 箇条書き・番号付き・ToDo リスト、記号と番号の種類・開始番号・逆順。
- **画像**: 挿入と編集、キャプション、配置、ハンドルでのリサイズ、ドラッグ＆ドロップ・貼り付け・ファイル選択でのアップロード（`imageUploader`）。
- **表**: 行・列の挿入と削除、セルの結合と分割、見出し行・列、キャプション、表とセルのプロパティ、Tab でのセル移動。
- **埋め込み・コード**: メディア埋め込み（YouTube など）、HTML 埋め込み、コードブロック（言語指定）、改ページ、目次、リンク。
- **入力補助**: Markdown 風の入力変換、スラッシュコマンド（行頭で `/`）、差し込み変数（`variables`。ツールバーの検索つきコンボボックスと、本文で `{{` と入力しての呼び出し）。
- **生産性**: 検索と置換、文字数・単語数と上限、自動保存（`autosave`）、全画面、ショートカット一覧。
- **ツールバー**: 項目の並び替え、`{ label, items, icon }` でドロップダウンにまとめるグループ、画像・表などを選んだときのコンテキストツールバー。既定の `DEFAULT_TOOLBAR` と、まとめ表示の `COMPACT_TOOLBAR`。
- **プラグイン**: 組み込み機能もすべてプラグイン。ボタン・セレクト・ドロップダウン・ショートカット・コンテキストツールバー・ステータス表示・読み込み時の調整を追加できる。
- **ドキュメントサイト**（日本語・ライブデモ付き）と、AI 用スキル（`skills/formulit/`、Agent Skills 形式）。

### 動作確認

- Chromium・Firefox・WebKit の 3 エンジンで自動テスト 95 項目に合格。
- macOS の Safari で ⌘ キーのショートカットと日本語入力の確定を手動で確認。

[0.5.5]: https://github.com/hidemikimura/formulit/releases/tag/v0.5.5
[0.5.4]: https://github.com/hidemikimura/formulit/releases/tag/v0.5.4
[0.5.3]: https://github.com/hidemikimura/formulit/releases/tag/v0.5.3
[0.5.2]: https://github.com/hidemikimura/formulit/releases/tag/v0.5.2
[0.5.1]: https://github.com/hidemikimura/formulit/releases/tag/v0.5.1
[0.5.0]: https://github.com/hidemikimura/formulit/releases/tag/v0.5.0
[0.4.0]: https://github.com/hidemikimura/formulit/releases/tag/v0.4.0
[0.3.0]: https://github.com/hidemikimura/formulit/releases/tag/v0.3.0
[0.2.1]: https://github.com/hidemikimura/formulit/releases/tag/v0.2.1
[0.2.0]: https://github.com/hidemikimura/formulit/releases/tag/v0.2.0
[0.1.1]: https://github.com/hidemikimura/formulit/releases/tag/v0.1.1
[0.1.0]: https://github.com/hidemikimura/formulit/releases/tag/v0.1.0
