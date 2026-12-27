/* Vite ?raw imports (source-level shader guards in tests) */
declare module '*?raw' {
  const content: string;
  export default content;
}
