export function valid(type: string, c: string) {
  if (c.length > 1024 || /\s/.test(c)) return false;
  if (c.startsWith("https://"))
    return (
      type !== "code" &&
      /^https:\/\/([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}([/?#].*)?$/.test(c)
    );
  return (
    type !== "link" &&
    c.length >= 4 &&
    /^#?[A-Za-z0-9]+(-[A-Za-z0-9]+)*$/.test(c)
  );
}
