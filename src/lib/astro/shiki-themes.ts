/**
 * Shiki themes for case-study code blocks, built from the design tokens
 * (DESIGN.md section 2). Day colours use the darker inks so every token
 * keeps at least 4.5:1 on --surface; the night ball tint is lightened in
 * the same hue for the same reason. Shiki writes both colours as CSS
 * variables and base.css picks one by [data-theme].
 */
import type { ThemeRegistration } from 'shiki';

interface Palette {
  name: string;
  type: 'light' | 'dark';
  background: string;
  text: string;
  comment: string;
  keyword: string;
  name_: string;
  number: string;
  string: string;
}

function theme(p: Palette): ThemeRegistration {
  return {
    name: p.name,
    type: p.type,
    colors: { 'editor.background': p.background, 'editor.foreground': p.text },
    tokenColors: [
      { settings: { foreground: p.text } },
      { scope: ['comment', 'punctuation.definition.comment'], settings: { foreground: p.comment } },
      {
        scope: ['keyword', 'storage', 'keyword.control', 'support.function.instruction'],
        settings: { foreground: p.keyword },
      },
      {
        scope: [
          'entity.name.function',
          'support.function',
          'variable.other.register',
          'variable.language',
          'entity.name.type',
        ],
        settings: { foreground: p.name_ },
      },
      { scope: ['constant.numeric', 'constant.language'], settings: { foreground: p.number } },
      { scope: ['string', 'string.quoted'], settings: { foreground: p.string } },
      // RISC-V mnemonics are support.function.riscv*; read them as keywords so
      // instructions and registers get different colours.
      { scope: ['support.function.riscv', 'support.function.pseudo.riscv'], settings: { foreground: p.keyword } },
    ],
  };
}

export const deskDay = theme({
  name: 'desk-day',
  type: 'light',
  background: '#FFFDF8',
  text: '#1C1A17',
  comment: '#6B645A',
  keyword: '#955200',
  name_: '#0D6763',
  number: '#B23A2E',
  string: '#0D6763',
});

export const deskNight = theme({
  name: 'desk-night',
  type: 'dark',
  background: '#1E1B17',
  text: '#EFE8DA',
  comment: '#A39A8B',
  keyword: '#F2A541',
  name_: '#4FA39D',
  number: '#EC6C57',
  string: '#4FA39D',
});
