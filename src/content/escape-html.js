export function escapeHtml(text) {
  const chars = {"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"};
  return String(text).replace(/[&<>"']/g, (char) => chars[char]);
}
