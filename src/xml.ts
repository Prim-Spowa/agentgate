/**
 * Mini lecteur XML à événements, suffisant pour les rapports JUnit et JaCoCo.
 * Aucune dépendance : l'action reste un seul fichier facile à auditer.
 */
export interface XmlHandlers {
  open?(name: string, attrs: Record<string, string>): void;
  text?(text: string): void;
  close?(name: string): void;
}

const ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|\w+);/g, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e] ?? m;
  });
}

export function walkXml(xml: string, h: XmlHandlers): void {
  let i = 0;
  const n = xml.length;
  while (i < n) {
    const lt = xml.indexOf("<", i);
    if (lt < 0) break;
    if (lt > i && h.text) {
      const t = xml.slice(i, lt);
      if (t.trim()) h.text(decodeEntities(t));
    }
    if (xml.startsWith("<!--", lt)) {
      const end = xml.indexOf("-->", lt + 4);
      i = end < 0 ? n : end + 3;
    } else if (xml.startsWith("<![CDATA[", lt)) {
      const end = xml.indexOf("]]>", lt + 9);
      h.text?.(xml.slice(lt + 9, end < 0 ? n : end));
      i = end < 0 ? n : end + 3;
    } else if (xml[lt + 1] === "?" || xml[lt + 1] === "!") {
      // Déclaration XML ou DOCTYPE (JaCoCo en a un).
      const end = xml.indexOf(">", lt);
      i = end < 0 ? n : end + 1;
    } else if (xml[lt + 1] === "/") {
      const end = xml.indexOf(">", lt);
      if (end < 0) break;
      h.close?.(xml.slice(lt + 2, end).trim());
      i = end + 1;
    } else {
      const end = findTagEnd(xml, lt + 1);
      if (end < 0) break;
      let body = xml.slice(lt + 1, end);
      const selfClosing = body.endsWith("/");
      if (selfClosing) body = body.slice(0, -1);
      const m = /^([^\s/>]+)/.exec(body);
      if (m) {
        const name = m[1];
        const attrs: Record<string, string> = {};
        const re = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
        let a: RegExpExecArray | null;
        const rest = body.slice(name.length);
        while ((a = re.exec(rest))) attrs[a[1]] = decodeEntities(a[3] ?? a[4] ?? "");
        h.open?.(name, attrs);
        if (selfClosing) h.close?.(name);
      }
      i = end + 1;
    }
  }
}

/** Fin de balise en ignorant les « > » placés dans une valeur d'attribut. */
function findTagEnd(xml: string, from: number): number {
  let quote = "";
  for (let i = from; i < xml.length; i++) {
    const c = xml[i];
    if (quote) {
      if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === ">") return i;
  }
  return -1;
}
