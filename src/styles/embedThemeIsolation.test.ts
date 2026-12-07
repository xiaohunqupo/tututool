import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const srcRoot = join(here, '..')

function read(rel: string) {
  return readFileSync(join(srcRoot, rel), 'utf8')
}

/** Library-shipped CSS must not paint the host document (§D.4 / §D.5). */
const LIB_STYLE_FILES = ['styles/tokens.css', 'styles/theme.css', 'styles/editor-ui.css']

describe('embed theme isolation (§D)', () => {
  it('lib entry does not import TDesign CSS (host owns the singleton)', () => {
    const lib = read('lib/index.ts')
    assert.equal(
      /tdesign-vue-next\/es\/style/.test(lib),
      false,
      'src/lib/index.ts must not import tdesign-vue-next styles',
    )
    assert.match(lib, /styles\/tokens\.css/)
    assert.match(lib, /styles\/theme\.css/)
    assert.match(lib, /styles\/editor-ui\.css/)
  })

  it('SPA shell (html/body/#app) is not part of library CSS', () => {
    const spa = read('styles/spa-shell.css')
    assert.match(spa, /html/)
    assert.match(spa, /#app/)
    for (const file of LIB_STYLE_FILES) {
      const css = read(file)
      assert.equal(/\bhtml\b\s*,/.test(css) || /^html\s*[,{]/m.test(css), false, `${file} must not style html`)
      assert.equal(/\bbody\b\s*[,{]/.test(css), false, `${file} must not style body`)
      assert.equal(/#app\b/.test(css), false, `${file} must not style #app`)
    }
  })

  it('library CSS scopes layout to .tt-page (no global * / naked tags)', () => {
    for (const file of LIB_STYLE_FILES) {
      const css = read(file)
      assert.equal(/^\s*\*\s*\{/m.test(css), false, `${file} must not use global *`)
      assert.equal(/^\s*(span|label|li)\s*[,{]/m.test(css), false, `${file} must not use naked tags`)
    }
    const tokens = read('styles/tokens.css')
    assert.match(tokens, /\.tt-page\s*\{/)
    assert.match(tokens, /\.tt-page,\s*\n\.tt-page \*/)
  })

  it('token / brand overrides stay on .tt-page, not :root', () => {
    const tokens = read('styles/tokens.css')
    const theme = read('styles/theme.css')
    assert.equal(/:root\s*\{/.test(tokens), false, 'tokens.css must not set :root vars that leak to host')
    assert.equal(/:root\s*\{/.test(theme), false, 'theme.css must not set :root brand on the host')
    assert.match(theme, /\.tt-page\s*\{/)
    assert.match(theme, /--td-brand-color/)
  })

  it('editor chrome that touches .t-button is island-scoped', () => {
    const ui = read('styles/editor-ui.css')
    if (ui.includes('.t-button')) {
      assert.match(ui, /\.tt-page\s+\.t-button/)
    }
  })
})
