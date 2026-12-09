/**
 * CodeMirror 6 bundle for the DSH Linux code editor window.
 *
 * Bundled to an IIFE (`window.DshEditorKit`) because the editor window loads a local file with
 * Node integration and no module loader; CodeMirror is vendored here so the window never fetches
 * code from a network at runtime.
 */
import { EditorState, Compartment } from '@codemirror/state'
import {
  EditorView, lineNumbers, highlightActiveLine, highlightActiveLineGutter, highlightSpecialChars,
  drawSelection, dropCursor, rectangularSelection, crosshairCursor, keymap,
} from '@codemirror/view'
import { history, defaultKeymap, historyKeymap, indentWithTab } from '@codemirror/commands'
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search'
import { autocompletion, completionKeymap, closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete'
import {
  bracketMatching, foldGutter, foldKeymap, indentOnInput, syntaxHighlighting, defaultHighlightStyle,
} from '@codemirror/language'
import { javascript } from '@codemirror/lang-javascript'
import { json } from '@codemirror/lang-json'
import { html } from '@codemirror/lang-html'
import { css } from '@codemirror/lang-css'
import { markdown } from '@codemirror/lang-markdown'
import { python } from '@codemirror/lang-python'
import { oneDark } from '@codemirror/theme-one-dark'

const EXTENSIONS = new Map([
  ['.js', () => javascript()], ['.mjs', () => javascript()], ['.cjs', () => javascript()],
  ['.jsx', () => javascript({ jsx: true })],
  ['.ts', () => javascript({ typescript: true })], ['.tsx', () => javascript({ typescript: true, jsx: true })],
  ['.json', () => json()], ['.jsonc', () => json()],
  ['.html', () => html()], ['.htm', () => html()], ['.vue', () => html()], ['.svelte', () => html()],
  ['.css', () => css()], ['.scss', () => css()], ['.less', () => css()],
  ['.md', () => markdown()], ['.markdown', () => markdown()],
  ['.py', () => python()], ['.pyi', () => python()],
])

function languageFor(filename) {
  const name = String(filename).toLowerCase()
  const dot = name.lastIndexOf('.')
  if (dot < 0) return []
  const loader = EXTENSIONS.get(name.slice(dot))
  return loader === undefined ? [] : [loader()]
}

/**
 * Create one editor view inside `parent`.
 * @param {{ parent: HTMLElement, doc: string, filename: string, theme: 'dark' | 'light',
 *           onChange?: (value: string) => void,
 *           onCursor?: (line: number, column: number) => void }} options
 */
export function createEditor(options) {
  const language = new Compartment()
  const theme = new Compartment()
  const view = new EditorView({
    parent: options.parent,
    state: EditorState.create({
      doc: options.doc,
      extensions: [
        lineNumbers(),
        foldGutter(),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        highlightSpecialChars(),
        history(),
        drawSelection(),
        dropCursor(),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        autocompletion(),
        rectangularSelection(),
        crosshairCursor(),
        highlightSelectionMatches(),
        syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
        keymap.of([
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...searchKeymap,
          ...historyKeymap,
          ...foldKeymap,
          ...completionKeymap,
          indentWithTab,
        ]),
        language.of(languageFor(options.filename)),
        theme.of(options.theme === 'dark' ? oneDark : []),
        EditorView.theme({
          '&': { height: '100%', fontSize: '13px' },
          '.cm-scroller': { fontFamily: "'JetBrains Mono', 'Fira Code', 'DejaVu Sans Mono', monospace", lineHeight: '1.55' },
          '.cm-content': { padding: '8px 0' },
          '.cm-gutters': { paddingLeft: '4px' },
        }),
        EditorView.updateListener.of(update => {
          if (update.docChanged && options.onChange !== undefined) options.onChange(update.state.doc.toString())
          if (options.onCursor !== undefined) {
            const head = update.state.selection.main.head
            const line = update.state.doc.lineAt(head)
            options.onCursor(line.number, head - line.from + 1)
          }
        }),
      ],
    }),
  })
  return {
    focus: () => { view.focus() },
    getValue: () => view.state.doc.toString(),
    setDoc: (text) => {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } })
    },
    setFilename: (filename) => { view.dispatch({ effects: language.reconfigure(languageFor(filename)) }) },
    setTheme: (value) => { view.dispatch({ effects: theme.reconfigure(value === 'dark' ? oneDark : []) }) },
    destroy: () => { view.destroy() },
  }
}
