export function countWords(markdown: string): number {
  return markdown.replace(/[#>*`~[\]()_-]/g, ' ').split(/\s+/).filter(Boolean).length;
}
