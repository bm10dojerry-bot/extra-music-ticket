// Produce a safe catalogue from deployed route templates, never from request URLs.
const fs = require("node:fs");
const path = require("node:path");
const files = dir => fs.readdirSync(dir, {withFileTypes:true}).flatMap(entry => {
  const name = path.join(dir, entry.name);
  return entry.isDirectory() ? files(name) : [name];
});
const staff = /^\/(admin|sale|staff|checkin|api|reset-password)(\/|$)/;
const routes = files("app").filter(name => /\/page\.[jt]sx?$/.test(name))
  .map(name => name.slice(3).replace(/\/page\.[jt]sx?$/, "").replace(/\/\([^/]+\)/g, "") || "/")
  .filter(route => !staff.test(route));
for (const name of files("public").filter(name => /\.html?$/.test(name))) {
  const route = name.slice("public".length);
  if (staff.test(route)) continue;
  routes.push(route);
  const html = fs.readFileSync(name, "utf8");
  if (!html.includes('src="/static-visitor-presence.mjs"')) {
    const script = '<script type="module" src="/static-visitor-presence.mjs" data-presence-page="'+route+'"></script>\n';
    fs.writeFileSync(name, html.replace(/<\/html>/i, script+"</html>"));
  }
}
fs.writeFileSync("lib/public-presence-pages.json", JSON.stringify(routes.sort(), null, 2)+"\n");
