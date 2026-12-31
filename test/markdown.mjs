// <formulit-markdown> のブラウザテスト
// 使い方: npm run test:markdown   （BROWSER=firefox|webkit で切替）
import { chromium, firefox, webkit } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' };
const server = createServer(async (req, res) => {
  try {
    const path = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    const body = await readFile(path);
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
}).listen(0);
const base = `http://localhost:${server.address().port}`;

const browserName = process.env.BROWSER ?? 'chromium';
const engine = { chromium, firefox, webkit }[browserName];
const browser = await engine.launch(browserName === 'chromium' && process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
console.log(`[${browserName} ${browser.version()}] formulit-markdown`);
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('dialog', (d) => { errors.push('dialog: ' + d.message()); d.dismiss(); });

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('  ✓', name); }
  catch (e) { fail++; console.log('  ✗', name, '\n     ', process.env.VERBOSE ? e.message : e.message.split('\n').slice(0, 3).join('\n      ')); }
}
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const eq = (a, b, label = '') => assert(a === b, `${label}\n期待: ${JSON.stringify(b)}\n実際: ${JSON.stringify(a)}`);

await page.goto(`${base}/demo/markdown.html`);
await page.waitForFunction(() => window.ed?.shadowRoot?.querySelector('.toolbar button'));

const val = () => page.evaluate(() => ed.value);
const setVal = (v) => page.evaluate((v) => { ed.value = v; }, v);
/** selector の要素の中の文字の位置 offset にカーソルを置く（テキストノードをたどる） */
const caret = (selector, offset = 0, index = 0) => page.evaluate(([s, o, i]) => {
  const el = ed.editable.querySelectorAll(s)[i];
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let t; let left = o;
  while ((t = w.nextNode())) { if (left <= t.length) break; left -= t.length; }
  ed.focusEditor();
  const r = document.createRange();
  if (t) r.setStart(t, left); else r.setStart(el, 0);
  r.collapse(true); ed.selectRange(r);
}, [selector, offset, index]);
const selectChars = (selector, a, b, index = 0) => page.evaluate(([s, a, b, i]) => {
  const el = ed.editable.querySelectorAll(s)[i];
  const t = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode();
  ed.focusEditor();
  const r = document.createRange(); r.setStart(t, a); r.setEnd(t, b); ed.selectRange(r);
}, [selector, a, b, index]);
const typeAtEnd = async (selector, text, index = 0) => {
  await page.evaluate(([s, i]) => {
    const el = ed.editable.querySelectorAll(s)[i];
    ed.focusEditor();
    const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); ed.selectRange(r);
  }, [selector, index]);
  await page.keyboard.type(text);
};
const click = (item) => page.click(`formulit-markdown >> button[data-item="${item}"]`);

const DOC = `Title
=====

Intro with __bold__ and _em_ and a [ref link][ref].

* star item
* second

1) paren list
2) two

<div class="note">

**Markdown inside HTML**

</div>

    indented code

~~~python
print("hi")
~~~

| a | b |
|:--|--:|
| 1 | 2 |

[ref]: https://example.com  "Example"
`;

console.log('原文の保持');
await test('未編集なら読み込んだ Markdown を 1 文字も変えずに返す', async () => {
  await setVal(DOC);
  eq(await val(), DOC);
  eq(await page.evaluate(() => ed.dirty), false, 'dirty');
});

await test('1 つの段落を編集しても、ほかのブロックは原文のまま（setext 見出し・* のリスト・__・参照定義・HTML ブロック・字下げコード・~~~）', async () => {
  await setVal(DOC);
  await typeAtEnd('ol li', ' three', 1);
  const out = await val();
  eq(out, DOC.replace('2) two', '2) two three'));
});

await test('新しい段落を足すと、そのブロックだけ書き足される', async () => {
  await setVal('# A\n\npara one\n\n\n\npara two\n');
  await typeAtEnd('p', '');
  await page.keyboard.press('Enter');
  await page.keyboard.type('added *x*');
  eq(await val(), '# A\n\npara one\n\nadded *x*\n\npara two\n');
});

await test('ブロックを削除しても、残りは原文のまま・参照定義は残る', async () => {
  await setVal('[x]: http://x.test\n\nfirst\n\nsecond [x]\n\nthird\n');
  await page.evaluate(() => ed.transact(() => ed.editable.querySelector('p').remove()));
  eq(await val(), '[x]: http://x.test\n\nsecond [x]\n\nthird\n');
});

await test('元に戻すと原文に戻る', async () => {
  await setVal(DOC);
  await typeAtEnd('p', ' 追記');
  assert((await val()).includes('追記'), '編集');
  for (let i = 0; i < 4; i++) await page.keyboard.press('ControlOrMeta+z');
  eq(await val(), DOC);
});

await test('空のエディタは空文字、全部消すと空文字', async () => {
  await setVal('');
  eq(await val(), '');
  await setVal('# a\n\nb\n');
  await page.evaluate(() => { ed.focusEditor(); document.execCommand('selectAll'); });
  await page.keyboard.press('Backspace');
  eq(await val(), '');
});

await test('preserve-source="false" なら全体を書き直す（書き方がそろう）', async () => {
  await page.evaluate(() => { ed.preserveSource = false; });
  await setVal('Title\n=====\n\n* a\n* b\n');
  await typeAtEnd('li', '!', 1);
  eq(await val(), '# Title\n\n* a\n* b!\n');
  await page.evaluate(() => { ed.preserveSource = true; });
});

await test('全体を書き直しても（preserve-source="false"）、読み込み直すと同じ内容になる', async () => {
  const r = await page.evaluate(async (doc) => {
    const norm = (h) => h.replace(/>\s+</g, '><').replace(/\s+/g, ' ').trim();
    const demo = document.querySelector('#ed');
    const samples = [doc, demo._initialValue];
    const out = [];
    for (const md of samples) {
      ed.preserveSource = true;
      ed.value = md;
      const before = norm(ed.editable.innerHTML);
      ed.preserveSource = false;
      ed.transact(() => ed.editable.append(document.createComment('x')));
      ed.transact(() => ed.editable.lastChild.remove());
      const rewritten = ed.value;
      ed.preserveSource = true;
      ed.value = rewritten;
      out.push({ same: norm(ed.editable.innerHTML) === before, rewritten, before, after: norm(ed.editable.innerHTML) });
    }
    return out;
  }, DOC);
  for (const x of r) assert(x.same, `書き直し: ${x.rewritten}\n前: ${x.before}\n後: ${x.after}`);
});

console.log('Markdown への書き出し（往復で内容が変わらない）');
const ROUNDTRIP = [
  '# h1\n\n## h2 with `code`\n\n###### h6',
  'a **bold** *em* ***both*** ~~del~~ `co`de` ``x`y``',
  '[link](https://a.test/p "T") [paren](https://a.test/(x)) <https://auto.test> https://bare.test/path',
  '![alt text](https://img.test/a.png "cap")',
  '- a\n- b\n  - c\n    1. d\n    2. e\n- f',
  '3. three\n4. four',
  '- loose\n\n- items\n\n  second para',
  '- [ ] todo\n- [x] done **b**',
  '> quote\n> - list\n>\n> > nested',
  '````\n```js\ninner fence\n```\n````',
  '```\n```',
  '| a | b | c |\n|:--|:-:|--:|\n| 1 | `x\\|y` | a \\| b |\n| 2 |  |  |',
  'para\n\n---\n\nafter',
  'line one\\\nline two  \nline three\nsoft wrap',
  '\\*not em\\* \\# \\_x\\_ snake_case a_b_c 1\\. \\[x\\] \\<b> &amp;copy; \\~\\~',
  '\\# not heading\n\n\\- not list\n\n1\\. not ordered\n\n\\> not quote',
  'html <span style="color: red">red **md**</span> <u>u</u> <sup>2</sup>',
  '<div class="box">\n<p>raw</p>\n</div>',
  '<details>\n<summary>more</summary>\n\ninside\n\n</details>',
  '日本語の<strong>「強調」</strong>と<em>（括弧）</em>、<s>「取消」</s>',
  '日本語の**強調**と*斜体*と~~取消~~',
  'a <br> b',
  '<!-- comment -->\n\ntext',
];
for (const md of ROUNDTRIP) {
  await test(`往復: ${JSON.stringify(md).slice(0, 60)}`, async () => {
    const r = await page.evaluate(async (md) => {
      const m = await import('@hidemikimura/formulit-markdown');
      const norm = (h) => h.replace(/>\s+</g, '><').replace(/\s+/g, ' ').trim();
      const html1 = m.markdownToHTML(md);
      const md2 = m.htmlToMarkdown(html1);
      const html2 = m.markdownToHTML(md2);
      return { ok: norm(html1) === norm(html2), html1: norm(html1), html2: norm(html2), md2 };
    }, md);
    assert(r.ok, `書き出し: ${JSON.stringify(r.md2)}\n元の HTML: ${r.html1}\n再読込み: ${r.html2}`);
  });
}

await test('書き出しの形: 表せないものは HTML のまま、画像は ![]()', async () => {
  const r = await page.evaluate(async () => {
    const { htmlToMarkdown } = await import('@hidemikimura/formulit-markdown');
    return [
      htmlToMarkdown('<p><span style="color:red">x</span> <b>b</b></p>'),
      htmlToMarkdown('<table><tbody><tr><td colspan="2">merged</td></tr></tbody></table>'),
      htmlToMarkdown('<figure class="image"><img src="a.png" alt="A"></figure>'),
      htmlToMarkdown('<figure class="image"><img src="a.png" alt="A"><figcaption>cap</figcaption></figure>'),
      htmlToMarkdown('<ul><li>a</li></ul><ul><li>b</li></ul>'),
      htmlToMarkdown('<p><a href="https://x.test" target="_blank" rel="noopener">x</a></p>'),
      htmlToMarkdown('<pre><code class="language-js">a\n</code></pre>'),
      htmlToMarkdown('<table><tbody><tr><td>h</td><td>i</td></tr><tr><td>1</td><td>2</td></tr></tbody></table>'),
      htmlToMarkdown('<my-card level="2">x</my-card>'),
    ];
  });
  eq(r[0], '<span style="color:red">x</span> **b**', 'span');
  eq(r[1], '<table><tbody><tr><td colspan="2">merged</td></tr></tbody></table>', '結合セル');
  eq(r[2], '![A](a.png)', '画像');
  assert(r[3].startsWith('<figure class="image">'), 'キャプション付き: ' + r[3]);
  eq(r[4], '- a\n\n* b', '続くリスト');
  eq(r[5], '<a href="https://x.test" target="_blank" rel="noopener">x</a>', 'target 付きリンク');
  eq(r[6], '```js\na\n```', 'コード');
  eq(r[7], '| h | i |\n| --- | --- |\n| 1 | 2 |', '見出し行なしの表');
  eq(r[8], '<my-card level="2">\nx</my-card>', '独自要素');
});

console.log('編集');
await test('入力変換: # 見出し・- 箇条書き・**太字**・[] ToDo・``` コード', async () => {
  await setVal('');
  await page.click('formulit-markdown .formulit-editable');
  await page.keyboard.type('# 見出し');
  await page.keyboard.press('Enter');
  await page.keyboard.type('本文 **太字** と `code`');
  await page.keyboard.press('Enter');
  await page.keyboard.type('- 項目');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('[] やること');
  // ToDo は直前の箇条書きとは別のリスト（同じ記号だとつながるので * にする）
  eq(await val(), '# 見出し\n\n本文 **太字** と `code`\n\n- 項目\n\n* [ ] やること');
});

await test('ツールバー: 太字・リンク解除・番号付きリスト・引用', async () => {
  await setVal('hello world\n\nsecond\n');
  await selectChars('p', 0, 5);
  await click('bold');
  eq(await val(), '**hello** world\n\nsecond\n', '太字');
  await caret('p', 2, 1);
  await click('ol');
  eq(await val(), '**hello** world\n\n1. second\n', '番号付き');
  await caret('p', 2);
  await click('quote');
  eq(await val(), '> **hello** world\n\n1. second\n', '引用');
});

await test('ToDo をクリックで完了にすると [x]', async () => {
  await setVal('- [ ] a\n- [ ] b\n');
  await page.click('formulit-markdown .formulit-editable li:nth-child(2) input');
  await page.waitForTimeout(50);
  eq(await val(), '- [ ] a\n- [x] b\n');
});

await test('Markdown で表せない書式（文字色）は HTML で残り、読み込み直しても同じ', async () => {
  await setVal('text here\n');
  await page.evaluate(() => { ed.toolbar = ['fontColor']; });
  await page.waitForTimeout(30);
  await selectChars('p', 0, 4);
  await click('fontColor');
  await page.click('formulit-markdown >> .panel button[data-color]');
  await page.evaluate(() => { ed.toolbar = null; });
  const out = await val();
  assert(/^<span style="color: [^"]+;?">text<\/span> here\n$/.test(out), out);
  await setVal(out);
  eq(await val(), out, '読み込み直し');
  assert(await page.evaluate(() => !!ed.editable.querySelector('span[style*=color]')), 'span');
});

await test('ソース表示で Markdown を編集して戻すと反映される', async () => {
  await setVal('# a\n');
  await click('source');
  await page.waitForFunction(() => ed.shadowRoot.querySelector('textarea.source'));
  eq(await page.evaluate(() => ed.shadowRoot.querySelector('textarea.source').value), '# a\n', 'ソースは Markdown');
  await page.evaluate(() => { const t = ed.shadowRoot.querySelector('textarea.source'); t.value = '# a\n\n- [x] b\n'; t.dispatchEvent(new Event('input')); });
  await click('source');
  await page.waitForTimeout(50);
  eq(await val(), '# a\n\n- [x] b\n');
  assert(await page.evaluate(() => !!ed.editable.querySelector('ul.todo-list input[checked]')), '描画');
});

await test('Markdown の文字を貼り付けると書式付きで入る（1 行ならインライン）', async () => {
  await setVal('start\n');
  await typeAtEnd('p', '');
  const paste = (text) => page.evaluate((text) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', text);
    const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    // Firefox は合成イベントの clipboardData を無視するので、明示的に持たせる
    Object.defineProperty(ev, 'clipboardData', { value: dt });
    ed.editable.dispatchEvent(ev);
  }, text);
  await paste(' **b** [l](https://l.test)');
  eq(await val(), 'start **b** [l](https://l.test)\n', 'インライン');
  await setVal('x\n');
  await typeAtEnd('p', '');
  await paste('## H\n\n- a\n- b');
  const out = await val();
  assert(out.includes('## H') && out.includes('- a\n- b'), out);
});

await test('コピーした text/plain は Markdown', async () => {
  await setVal('a **b** c\n\n- x\n');
  const text = await page.evaluate(() => {
    ed.focusEditor();
    const r = document.createRange(); r.selectNodeContents(ed.editable); ed.selectRange(r);
    const dt = new DataTransfer();
    const ev = new ClipboardEvent('copy', { clipboardData: dt, bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'clipboardData', { value: dt });
    ed.editable.dispatchEvent(ev);
    return [dt.getData('text/plain'), dt.getData('text/html')];
  });
  eq(text[0], 'a **b** c\n\n- x');
  assert(text[1].includes('<strong>b</strong>') && !text[1].includes('data-formulit'), text[1]);
});

await test('差し込み変数を挿入できる（{{ title }}）', async () => {
  await setVal('Hi\n');
  await typeAtEnd('p', ' ');
  await page.evaluate(() => ed.insertVariable('title'));
  eq(await val(), 'Hi {{ title }}\n');
});

await test('差し込み変数は変数名で表示し、Markdown では変数値（読み込んだ本文も）', async () => {
  await page.evaluate(() => { ed.variables = [{ label: 'タイトル', value: 'title' }]; });
  await setVal('A {{title}} b\n');
  const r = await page.evaluate(() => ed.editable.querySelector('[data-formulit-variable]')?.textContent);
  eq(r, '{{ タイトル }}');
  eq(await val(), 'A {{title}} b\n');
  await typeAtEnd('p', '!');
  eq(await val(), 'A {{title}} b!\n');
  await page.evaluate(() => ed.insertVariable('title'));
  eq(await val(), 'A {{title}} b!{{ title }}\n');
  await page.evaluate(() => { ed.variables = null; });
});

console.log('日本語入力（IME）での入力変換');
/**
 * IME で text を確定したのと同じ状態にする。
 * Chromium は実際の IME 入力（CDP）、ほかのブラウザは文字を入れてから compositionend を送る。
 */
const imeCommit = async (text) => {
  if (browserName === 'chromium') {
    const cdp = await page.context().newCDPSession(page);
    for (let i = 1; i <= text.length; i++) await cdp.send('Input.imeSetComposition', { text: text.slice(0, i), selectionStart: i, selectionEnd: i });
    await cdp.send('Input.insertText', { text });
    await cdp.detach();
  } else {
    await page.evaluate((t) => {
      ed.editable.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
      ed.editable.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertCompositionText', data: t, isComposing: true, bubbles: true }));
      const r = ed.getRange();
      let node = r.startContainer;
      if (node.nodeType !== 3) {
        const tn = document.createTextNode('');
        r.insertNode(tn);
        node = tn;
        r.setStart(tn, 0);
      }
      node.insertData(r.startOffset, t);
      ed.setCaretAt(node, r.startOffset + t.length);
      ed.editable.dispatchEvent(new CompositionEvent('compositionend', { data: t, bubbles: true }));
    }, text);
  }
  await page.waitForTimeout(60);
};
const atNewParagraph = async () => {
  await setVal('z\n');
  await typeAtEnd('p', '');
  await page.keyboard.press('Enter');
};

await test('IME で確定した `あいうえお`・全角の ｀あいうえお｀ はインラインコードになる', async () => {
  await atNewParagraph();
  await imeCommit('`あいうえお`');
  eq(await val(), 'z\n\n`あいうえお`\n');
  await atNewParagraph();
  await imeCommit('｀あいうえお｀');
  eq(await val(), 'z\n\n`あいうえお`\n');
  // 続けて入力した文字はコードの外
  await page.keyboard.type('a');
  eq(await val(), 'z\n\n`あいうえお`a\n');
});

await test('IME で確定した ``` / ｀｀｀ と全角空白でコードブロックになる', async () => {
  await atNewParagraph();
  await imeCommit('```');
  await imeCommit('\u3000');
  eq(await val(), 'z\n\n```plaintext\n```\n');
  await atNewParagraph();
  await imeCommit('｀｀｀　');
  eq(await val(), 'z\n\n```plaintext\n```\n');
});

await test('全角空白で見出し・箇条書きにもなる。全角の ＊ ～ は記号として扱わない', async () => {
  await atNewParagraph();
  await page.keyboard.type('#');
  await imeCommit('\u3000');
  await page.keyboard.type('T');
  eq(await val(), 'z\n\n# T\n');
  await atNewParagraph();
  await imeCommit('＊注意＊と～～だ～～');
  eq(await val(), 'z\n\n＊注意＊と～～だ～～\n');
});

await test('``` / ```js の行で Enter を押すとコードブロックになる（言語指定・IME の確定でも）', async () => {
  await atNewParagraph();
  await page.keyboard.type('```');
  await page.keyboard.press('Enter');
  await page.keyboard.type('a');
  eq(await val(), 'z\n\n```plaintext\na\n```\n');
  await atNewParagraph();
  await page.keyboard.type('```js');
  await page.keyboard.press('Enter');
  eq(await val(), 'z\n\n```js\n```\n');
  await atNewParagraph();
  await imeCommit('｀｀｀');
  await page.keyboard.press('Enter');
  eq(await val(), 'z\n\n```plaintext\n```\n');
  // 1 回の「元に戻す」で、入力した ｀｀｀ の行に戻る
  await page.keyboard.press('ControlOrMeta+z');
  eq(await val(), 'z\n\n｀｀｀\n');
});

await test('``` の後ろに文字がある・文中の ``` では Enter で普通に改行する', async () => {
  await atNewParagraph();
  await page.keyboard.type('a```');
  await page.keyboard.press('Enter');
  await page.keyboard.type('b');
  eq(await val(), 'z\n\na\\`\\`\\`\n\nb\n');
  // ``` の直後にカーソルがあっても、後ろに文字が続く場合は改行
  await atNewParagraph();
  await page.keyboard.type('```x');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  eq(await val(), 'z\n\n\\`\\`\\`\n\nx\n');
});

console.log('コードの外へ出る');
await test('インラインコードを閉じた直後の日本語入力は、続けて確定してもコードの外に入る', async () => {
  await atNewParagraph();
  await page.keyboard.type('`ab`');
  await imeCommit('あい');
  await imeCommit('うえ');
  eq(await val(), 'z\n\n`ab`あいうえ\n');
  await atNewParagraph();
  await imeCommit('`あ`');
  await imeCommit('あ');
  eq(await val(), 'z\n\n`あ`あ\n');
});

await test('インラインコードの末尾で → を押すとコードの外に出る（文字は飛ばさず、原文も変えない）', async () => {
  await setVal('x `ab`\n\n__y__\n');
  await typeAtEnd('code', '');
  await page.keyboard.press('ArrowRight');
  eq(await val(), 'x `ab`\n\n__y__\n');
  await page.keyboard.type('Z');
  eq(await val(), 'x `ab`Z\n\n__y__\n');
  await setVal('x `ab` y\n');
  await typeAtEnd('code', '');
  await page.keyboard.press('ArrowRight');
  await imeCommit('あ');
  eq(await val(), 'x `ab`あ y\n');
  // → を押さなければ、これまでどおりコードの中
  await setVal('x `ab`\n');
  await typeAtEnd('code', 'Z');
  eq(await val(), 'x `abZ`\n');
});

await test('コードブロックの最後の行で ``` + Enter を押すと閉じて、次に空の段落ができる', async () => {
  for (const fence of ['```', '｀｀｀']) {
    await setVal('1\n\n2\n\n## 4\n');
    await typeAtEnd('p', '', 1);
    await page.keyboard.press('Enter');
    await page.keyboard.type('```');
    await page.keyboard.press('Enter');
    await page.keyboard.type('c');
    await page.keyboard.press('Enter');
    if (fence === '```') await page.keyboard.type(fence); else await imeCommit(fence);
    await page.keyboard.press('Enter');
    await page.keyboard.type('Z');
    eq(await val(), '1\n\n2\n\n```plaintext\nc\n```\n\nZ\n\n## 4\n');
  }
});

await test('コードブロックの途中の行の ``` では閉じない', async () => {
  await setVal('````\na\nb\n````\n');
  await caret('code', 1);
  await page.keyboard.press('Enter');
  await page.keyboard.type('```');
  await page.keyboard.press('Enter');
  eq(await page.evaluate(() => ed.editable.querySelector('code').textContent.trimEnd()), 'a\n```\n\nb');
});

/** 空の入力欄にして、文字とキー（{ key }）を順に打つ */
const typeFromEmpty = async (...steps) => {
  await setVal('');
  await page.evaluate(() => ed.focusEditor());
  await typeSteps(...steps);
};
const typeSteps = async (...steps) => {
  for (const s of steps) await (s.key ? page.keyboard.press(s.key) : page.keyboard.type(s));
};
const ENTER = { key: 'Enter' };
const SHIFT_ENTER = { key: 'Shift+Enter' };
const codeHasBr = () => page.evaluate(() => !!ed.editable.querySelector('pre br'));

await test('コードブロックの Shift+Enter は文字の改行になり、``` の行でも閉じず、続きの行がつながらない', async () => {
  await typeFromEmpty('```', ENTER, 'a', ENTER, '```', SHIFT_ENTER, 'b', ENTER, 'c', ENTER, 'd');
  eq(await val(), '````plaintext\na\n```\nb\nc\nd\n````');
  eq(await codeHasBr(), false, '<br> を入れない');
});

await test('コードブロックで Shift+Enter のあとも、末尾で Enter を 3 回・``` + Enter で抜けられる', async () => {
  await typeFromEmpty('```', ENTER, '```', SHIFT_ENTER, 'b', ENTER, ENTER, ENTER, 'x', ENTER, '```', ENTER, 'y');
  eq(await val(), '````plaintext\n```\nb\n````\n\nx\n\n```plaintext\ny\n```', 'Enter を 3 回');
  await typeFromEmpty('```', ENTER, '```', SHIFT_ENTER, 'b', ENTER, '```', ENTER, 'x');
  eq(await val(), '````plaintext\n```\nb\n````\n\nx', '``` + Enter');
});

await test('空のコードブロックでも、Enter を 3 回押すと抜けられる', async () => {
  await typeFromEmpty('```', ENTER, ENTER, ENTER, ENTER, 'x');
  eq(await val(), '```plaintext\n```\n\nx');
});

await test('コードブロックの Shift+Enter：何回押しても抜けず、行の途中・範囲選択でも改行になる', async () => {
  await typeFromEmpty('```', ENTER, 'a', SHIFT_ENTER, SHIFT_ENTER, SHIFT_ENTER, SHIFT_ENTER, 'b');
  eq(await val(), '```plaintext\na\n\n\n\nb\n```', '4 回');
  await setVal('```\nabcd\n```\n');
  await selectChars('code', 1, 3);
  await typeSteps(SHIFT_ENTER, 'X');
  eq(await val(), '```\na\nXd\n```\n', '範囲選択');
});

await test('コードブロックの Shift+Enter は、1 回の「元に戻す」で押す前に戻る', async () => {
  await typeFromEmpty('```', ENTER, 'a', ENTER, '```', SHIFT_ENTER);
  await page.keyboard.press('ControlOrMeta+z');
  eq(await val(), '````plaintext\na\n```\n````');
  await typeSteps('Z');
  eq(await val(), '````plaintext\na\n```Z\n````', 'カーソルの位置');
});

await test('コードブロックの外の Shift+Enter は、これまでどおり段落内改行になる', async () => {
  await page.evaluate(() => {
    window.shiftEnterTaken = null;
    ed.editable.addEventListener('keydown', (e) => { if (e.key === 'Enter') window.shiftEnterTaken = e.defaultPrevented; });
  });
  await typeFromEmpty('a', SHIFT_ENTER, 'b');
  eq(await page.evaluate(() => window.shiftEnterTaken), false, 'ブラウザに任せる');
  // Playwright の WebKit は Shift+Enter を段落の分割（insertNewline:）として送るので、結果は比べない
  if (browserName !== 'webkit') eq(await val(), 'a\\\nb');
});

await test('<br> の混ざったコードブロックでも、改行・閉じる・インデント・解除ができる', async () => {
  /** code の中身を html にして、末尾（子の最後）か、指定した子の直前にカーソルを置く */
  const setCode = async (html, at) => {
    await setVal('```\nq\n```\n');
    await page.evaluate(([h, i]) => {
      const code = ed.editable.querySelector('code');
      code.innerHTML = h;
      ed.focusEditor();
      ed.setCaretAt(code, i ?? code.childNodes.length);
    }, [html, at]);
  };
  await setCode('a<br>b');
  await typeSteps(ENTER, 'c', ENTER, 'd');
  eq(await val(), '```\na\nb\nc\nd\n```\n', 'Enter');
  await setCode('a<br>b<br>c', 3);
  await typeSteps(ENTER, 'X');
  eq(await val(), '```\na\nb\nX\nc\n```\n', '途中で Enter');
  await setCode('a<br>b');
  await typeSteps(SHIFT_ENTER, 'c');
  eq(await val(), '```\na\nb\nc\n```\n', 'Shift+Enter');
  await setCode('a<br>b');
  await typeSteps(ENTER, ENTER, ENTER, 'x');
  eq(await val(), '```\na\nb\n```\n\nx\n', 'Enter を 3 回');
  await setCode('a<br>```');
  await typeSteps(ENTER, 'x');
  eq(await val(), '```\na\n```\n\nx\n', '``` + Enter');
  await setCode('a<br>b');
  await typeSteps({ key: 'Tab' }, { key: 'Shift+Tab' });
  eq(await val(), '```\na\nb\t\n```\n', 'Tab・Shift+Tab');
  await setCode('a<br>b');
  await click('codeBlock');
  await page.click('formulit-markdown >> .panel button[data-lang=""]');
  eq(await val(), 'a\n\nb\n', '解除');
});

await test('見出しの先頭で Enter を押すと、上に書式のない空の段落ができる', async () => {
  await setVal('1\n\n## 4\n');
  await caret('h2', 0);
  await page.keyboard.press('Enter');
  eq(await page.evaluate(() => [...ed.editable.children].map((e) => e.localName).join()), 'p,p,h2');
  await page.keyboard.type('A');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.type('Z');
  eq(await val(), '1\n\nZ\n\n## A4\n');
  // 途中での Enter は、これまでどおり見出しを分ける
  await setVal('## ab\n');
  await caret('h2', 1);
  await page.keyboard.press('Enter');
  eq(await page.evaluate(() => ed.editable.querySelector('h2').textContent), 'a');
});

await test('段落内改行の途中の行でも ``` でコードブロックになり、後ろの行は次の段落に残る', async () => {
  for (const key of ['Enter', ' ']) {
    await setVal('1\\\n2\\\n3\n');
    await page.evaluate(() => {
      const t = [...ed.editable.querySelector('p').childNodes].find((n) => n.nodeType === 3 && n.data.includes('2'));
      ed.focusEditor();
      const r = document.createRange(); r.setStart(t, t.length); r.collapse(true); ed.selectRange(r);
    });
    await page.keyboard.press('Enter');
    await page.keyboard.type('```');
    await page.keyboard.press(key);
    await page.keyboard.type('c');
    eq(await val(), '1\\\n2\n\n```plaintext\nc\n```\n\n3\n');
  }
});

/** md の中の文字 X を text に置き換え、続けてキーなどを打つ（選択して打つと、Firefox は直前の <br> も消すため 1 文字目は直接入れる） */
const typeAtX = async (md, text, ...rest) => {
  await setVal(md);
  await page.evaluate((c) => {
    const w = document.createTreeWalker(ed.editable, NodeFilter.SHOW_TEXT);
    let t; while ((t = w.nextNode()) && !t.data.includes('X'));
    const at = t.data.indexOf('X');
    t.replaceData(at, 1, c);
    ed.focusEditor();
    ed.setCaretAt(t, at + 1);
  }, text[0]);
  await typeSteps(...(text.length > 1 ? [text.slice(1)] : []), ...rest);
};

await test('段落内改行の 2 行目以降の ``` でもコードブロックになり、前の行は段落に残る', async () => {
  for (const key of ['Enter', ' ']) {
    await typeAtX('aaa\\\nX\n', '```js', { key }, 'c');
    eq(await val(), 'aaa\n\n```js\nc\n```\n', `最後の行 ${key}`);
    await typeAtX('1\\\n2\\\nX\\\n4\\\n5\n', '```', { key }, 'c');
    eq(await val(), '1\\\n2\n\n```plaintext\nc\n```\n\n4\\\n5\n', `途中の行 ${key}`);
    await typeAtX('**a\\\nX**\n', '```', { key }, 'c');
    eq(await val(), '**a**\n\n```plaintext\nc\n```\n', `太字の中 ${key}`);
  }
  // Playwright の WebKit は Shift+Enter を段落の分割として送るので、ほかのブラウザだけ
  if (browserName !== 'webkit') {
    await typeFromEmpty('aaa', SHIFT_ENTER, '```', ENTER, 'c');
    eq(await val(), 'aaa\n\n```plaintext\nc\n```', 'Shift+Enter から');
  }
});

await test('``` の前の行が空行でも、余計な改行を残さずコードブロックになる', async () => {
  for (const [html, before] of [['aaa<br><br>``', 'aaa\n\n'], ['<br>``', '']]) {
    await setVal('q\n');
    await page.evaluate((h) => {
      const p = ed.editable.querySelector('p');
      p.innerHTML = h;
      ed.focusEditor();
      ed.setCaretAt(p.lastChild, 2);
    }, html);
    await typeSteps('`', ENTER, 'c');
    eq((await val()).trimStart(), `${before}\`\`\`plaintext\nc\n\`\`\`\n`, html);
  }
});

await test('2 行目以降の ``` の変換は、1 回の「元に戻す」で ``` の行に戻る', async () => {
  for (const [key, line] of [['Enter', '```'], [' ', '``` ']]) {
    await typeAtX('aaa\\\nX\\\nbbb\n', '```', { key });
    await page.keyboard.press('ControlOrMeta+z');
    eq(await page.evaluate(() => {
      const p = ed.editable.querySelector('p').cloneNode(true);
      p.querySelectorAll('br').forEach((b) => b.replaceWith('|'));
      return [ed.editable.children.length, p.textContent.replace(/\n/g, '').replace(/\u00a0/g, ' ')].join();
    }), `1,aaa|${line}|bbb`, key);
  }
});

await test('2 行目以降でも、``` の前後に文字がある行や、# ・- などは変換しない', async () => {
  for (const [text, key] of [['x```', 'Enter'], ['#', ' '], ['-', ' '], ['>', ' ']]) {
    await typeAtX('aaa\\\nX\n', text, { key }, 'c');
    eq(await page.evaluate(() => ed.editable.querySelectorAll('pre,h1,ul,blockquote').length), 0, text);
  }
  await typeAtX('aaa\\\nXzzz\n', '```', ENTER);
  eq(await page.evaluate(() => ed.editable.querySelectorAll('pre').length), 0, '後ろに文字');
});

console.log('リストの入れ子');
/** n 番目の li の、子リストより前の文字の末尾にカーソルを置く */
const caretInItem = (index) => page.evaluate((i) => {
  const li = ed.editable.querySelectorAll('li')[i];
  const t = document.createTreeWalker(li, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.data.trim() ? 1 : 3) }).nextNode();
  ed.focusEditor();
  const r = document.createRange(); r.setStart(t, t.length); r.collapse(true); ed.selectRange(r);
}, index);

await test('Tab で一つ上の項目の子リストにし、Shift+Tab で戻す', async () => {
  await setVal('- a\n- b\n- c\n');
  await caretInItem(1);
  await page.keyboard.press('Tab');
  eq(await val(), '- a\n  - b\n- c\n');
  // カーソルは同じ位置のまま入力できる
  await page.keyboard.type('!');
  eq(await val(), '- a\n  - b!\n- c\n');
  await page.keyboard.press('Shift+Tab');
  eq(await val(), '- a\n- b!\n- c\n');
});

await test('既にある子リストの末尾に入り、2 段目・番号付き・ToDo も入れ子にできる', async () => {
  await setVal('- a\n  - x\n- b\n');
  await caretInItem(2);
  await page.keyboard.press('Tab');
  eq(await val(), '- a\n  - x\n  - b\n');
  await page.keyboard.press('Tab');
  eq(await val(), '- a\n  - x\n    - b\n');
  await setVal('1. a\n2. b\n');
  await caretInItem(1);
  await page.keyboard.press('Tab');
  eq(await val(), '1. a\n   1. b\n');
  await setVal('- [ ] a\n- [x] b\n');
  await caretInItem(1);
  await page.keyboard.press('Tab');
  eq(await val(), '- [ ] a\n  - [x] b\n');
});

await test('Shift+Tab で戻すと、後ろの項目はその子になって順序を保つ', async () => {
  await setVal('- a\n  - b\n  - c\n- d\n');
  await caretInItem(1);
  await page.keyboard.press('Shift+Tab');
  eq(await val(), '- a\n- b\n  - c\n- d\n');
});

await test('先頭の項目の Tab・最上位の Shift+Tab は何もしない（フォーカスも移らない）', async () => {
  await setVal('- a\n- b\n');
  await caretInItem(0);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  eq(await val(), '- a\n- b\n');
  const focused = await page.evaluate(() => ed.contains(document.activeElement) || ed.shadowRoot.activeElement != null || document.activeElement === ed);
  if (!focused) throw new Error('フォーカスが外れた');
});

await test('ツールバーのインデント・インデント解除（複数の項目を選んでまとめて）', async () => {
  await setVal('- a\n- b\n- c\n');
  await page.evaluate(() => {
    const lis = ed.editable.querySelectorAll('li');
    ed.focusEditor();
    const r = document.createRange(); r.setStart(lis[1].firstChild, 0); r.setEnd(lis[2].firstChild, 1); ed.selectRange(r);
  });
  await click('listIndent');
  eq(await val(), '- a\n  - b\n  - c\n');
  await click('listOutdent');
  eq(await val(), '- a\n- b\n- c\n');
});

await test('リストの外の段落では入れ子のボタンは押せず、HTML も引用も混ざらない', async () => {
  await setVal('para\n');
  await caret('p', 2);
  await page.waitForFunction(() => ed.shadowRoot.querySelector('button[data-item="listIndent"]')?.disabled);
  const state = await page.evaluate(() => ({
    indent: ed.shadowRoot.querySelector('button[data-item="listIndent"]')?.disabled,
    outdent: ed.shadowRoot.querySelector('button[data-item="listOutdent"]')?.disabled,
    plain: !!ed.shadowRoot.querySelector('button[data-item="indent"]'),
  }));
  if (!state.indent || !state.outdent || state.plain) throw new Error(JSON.stringify(state));
  await page.keyboard.press('Tab');
  eq(await val(), 'para\n');
});

console.log('組み込み');
await test('<script type="text/markdown"> の初期値は共通の字下げを取って読み込む', async () => {
  const out = await page.evaluate(async () => {
    const box = document.createElement('div');
    box.innerHTML = `<formulit-markdown><script type="text/markdown">
        # T

        - a
          - b
    <\/script></formulit-markdown>`;
    document.body.append(box);
    const el = box.querySelector('formulit-markdown');
    await el.updateComplete;
    const r = [el.value, el.editable.querySelector('ul ul li')?.textContent];
    box.remove();
    return r;
  });
  eq(out[0], '# T\n\n- a\n  - b');
  eq(out[1], 'b');
});

await test('フォーム: FormData に Markdown が入り、reset で初期値に戻る', async () => {
  const out = await page.evaluate(async () => {
    const f = document.createElement('form');
    const el = document.createElement('formulit-markdown');
    el.setAttribute('name', 'body');
    el.value = '**init**';
    f.append(el);
    document.body.append(f);
    await el.updateComplete;
    el.value = 'changed';
    const a = new FormData(f).get('body');
    f.reset();
    const b = el.value;
    f.remove();
    return [a, b];
  });
  eq(out[0], 'changed');
  eq(out[1], '**init**');
});

await test('Lit のテンプレートで .value を渡せる', async () => {
  const out = await page.evaluate(async () => {
    const { html, render } = await import('lit');
    const box = document.createElement('div');
    document.body.append(box);
    render(html`<formulit-markdown .value=${'# lit'}></formulit-markdown>`, box);
    const el = box.querySelector('formulit-markdown');
    await el.updateComplete;
    const r = [el.value, el.editable.querySelector('h1')?.textContent, el.shadowRoot.querySelectorAll('.toolbar [data-item]').length];
    box.remove();
    return r;
  });
  eq(out[0], '# lit');
  eq(out[1], 'lit');
  assert(out[2] > 10 && out[2] < 30, 'Markdown 用のツールバー: ' + out[2]);
});

await test('危険な HTML・URL は除去される（script / on* / javascript:）', async () => {
  await setVal('<script>alert(1)</script>\n\n<img src=x onerror="alert(2)">\n\n[x](javascript:alert(3))\n');
  const html = await page.evaluate(() => ed.editable.innerHTML);
  assert(!/<script|onerror|href="javascript:/.test(html), html);
  const out = await val();
  assert(!/<script|onerror/.test(out), out);
});

await test('<formulit-editor> と同じページで共存し、互いの既定ツールバーは別', async () => {
  const out = await page.evaluate(async () => {
    const a = document.createElement('formulit-editor');
    const b = document.createElement('formulit-markdown');
    document.body.append(a, b);
    await a.updateComplete; await b.updateComplete;
    const n = (el) => el.shadowRoot.querySelectorAll('.toolbar [data-item]').length;
    const r = [n(a), n(b), !!a.shadowRoot.querySelector('[data-item="fontColor"]'), !!b.shadowRoot.querySelector('[data-item="fontColor"]')];
    a.remove(); b.remove();
    return r;
  });
  assert(out[0] > out[1] && out[2] && !out[3], JSON.stringify(out));
});

await test('シャドウ DOM の中：選択して太字 → **、getSelectionMarkdown()、コピー', async () => {
  await page.evaluate(() => {
    if (!customElements.get('md-shadow-host')) {
      customElements.define('md-shadow-host', class extends HTMLElement {
        constructor() { super(); this.attachShadow({ mode: 'open' }).innerHTML = '<formulit-markdown></formulit-markdown>'; }
      });
    }
    const h = document.createElement('md-shadow-host');
    document.body.append(h);
    window.smd = h.shadowRoot.querySelector('formulit-markdown');
    smd.value = 'hello world\n\n- a\n';
  });
  await page.click('md-shadow-host formulit-markdown .formulit-editable p');
  await page.keyboard.press('End');
  for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowLeft');
  eq(await page.evaluate(() => smd.getSelectionMarkdown()), 'world', 'getSelectionMarkdown');
  await page.click('md-shadow-host formulit-markdown >> button[data-item="bold"]');
  eq(await page.evaluate(() => smd.value), 'hello **world**\n\n- a\n', '太字');
  const copied = await page.evaluate(() => {
    const r = document.createRange(); r.selectNodeContents(smd.editable); smd.focusEditor(); smd.selectRange(r);
    const dt = new DataTransfer();
    const ev = new ClipboardEvent('copy', { clipboardData: dt, bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'clipboardData', { value: dt });
    smd.editable.dispatchEvent(ev);
    return dt.getData('text/plain');
  });
  eq(copied, 'hello **world**\n\n- a', 'コピー');
  await page.evaluate(() => document.querySelector('md-shadow-host').remove());
});

await test('ページエラー・alert が発生していない', async () => {
  assert(errors.length === 0, errors.join('\n'));
});

await page.setViewportSize({ width: 1280, height: 900 });
await page.goto(`${base}/demo/markdown.html`);
await page.waitForFunction(() => window.ed?.shadowRoot?.querySelector('.toolbar button'));
await page.screenshot({ path: new URL(`./screenshot-markdown-${browserName}.png`, import.meta.url).pathname, fullPage: true });

console.log(`\n[${browserName}] formulit-markdown ${pass} passed, ${fail} failed`);
await browser.close();
server.close();
process.exit(fail ? 1 : 0);
