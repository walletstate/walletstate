#!/usr/bin/env node
// Proves the web checks reject what they are meant to reject: each sample must fail its check.
import { readFileSync } from 'node:fs';
import { ESLint } from 'eslint';
import * as prettier from 'prettier';
import ts from 'typescript';

let failed = 0;
const expectFailure = (name, rejected) => {
  console.log(`${rejected ? 'ok  ' : 'FAIL'} ${name}`);
  if (!rejected) failed++;
};

const eslint = new ESLint();
const lint = async (code, filePath) => (await eslint.lintText(code, { filePath }))[0].messages;

const unmarked = await lint('<p>Без маркера</p>\n', 'src/app/sample.html');
expectFailure(
  'unmarked template text is a lint error',
  unmarked.some((m) => m.ruleId === '@angular-eslint/template/i18n'),
);

const anyType = await lint('export const value: any = 1;\n', 'src/app/sample.ts');
expectFailure(
  '`any` is a lint error',
  anyType.some((m) => m.ruleId === '@typescript-eslint/no-explicit-any'),
);

const decorator = await lint(
  "import { Component, Input } from '@angular/core';\n@Component({ selector: 'ws-x', template: '' })\nexport class X {\n  @Input() value = '';\n}\n",
  'src/app/sample.ts',
);
expectFailure(
  'decorator inputs are a lint error',
  decorator.some((m) => m.ruleId === '@angular-eslint/prefer-signals'),
);

const options = await prettier.resolveConfig('src/app/sample.ts');
const formatted = await prettier.check('export const  value = { a:1 }\n', {
  ...options,
  filepath: 'src/app/sample.ts',
});
expectFailure('unformatted code fails the format check', !formatted);

const config = JSON.parse(readFileSync('tsconfig.json', 'utf8'));
const program = ts.createProgram({
  rootNames: ['sample.ts'],
  options: {
    ...ts.convertCompilerOptionsFromJson(config.compilerOptions, '.').options,
    noEmit: true,
  },
  host: (() => {
    const host = ts.createCompilerHost({});
    const original = host.getSourceFile;
    host.getSourceFile = (file, lang) =>
      file === 'sample.ts'
        ? ts.createSourceFile(file, "export const n: number = 'one';\n", lang)
        : original.call(host, file, lang);
    host.fileExists = (file) => file === 'sample.ts' || ts.sys.fileExists(file);
    return host;
  })(),
});
expectFailure('a type error fails the type check', ts.getPreEmitDiagnostics(program).length > 0);

const angular = config.angularCompilerOptions ?? {};
expectFailure(
  'templates are type-checked strictly (strictTemplates)',
  angular.strictTemplates === true,
);

if (failed) process.exit(1);
console.log('ok: the web checks reject type, template, lint, i18n and format violations');
