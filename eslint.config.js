import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/', '**/coverage/', '.superpowers/', '**/node_modules/', 'corpus/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
);
