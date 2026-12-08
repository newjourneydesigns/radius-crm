import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';

const eslintConfig = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': 'warn',
      'react/no-unescaped-entities': 'warn',
      // React Compiler rules that eslint-plugin-react-hooks 7 (bundled with
      // eslint-config-next 16) added as errors. Existing code predates them;
      // keep them visible as warnings rather than blocking CI.
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/preserve-manual-memoization': 'warn',
      'react-hooks/immutability': 'warn',
      'react-hooks/static-components': 'warn',
      'react-hooks/use-memo': 'warn',
      'react-hooks/refs': 'warn',
      'react-hooks/purity': 'warn',
      'react-hooks/incompatible-library': 'warn',
      // eslint-config-next 16 now applies this to app/ too; the few plain <a>
      // links (e.g. logout) are deliberate full-page navigations.
      '@next/next/no-html-link-for-pages': 'warn',
    },
  },
  {
    ignores: [
      'node_modules/**',
      '.next/**',
      'out/**',
      'public/**',
      'netlify/**',
      'boards-starter/**',
      'next-env.d.ts',
    ],
  },
];

export default eslintConfig;
