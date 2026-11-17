// Vite's `?raw` imports: the file as text (Art.tsx).
declare module "*.svg?raw" {
  const svg: string;
  export default svg;
}
