export function normalizeHost(host) {
  return host.trim().toLowerCase().replace(/\.$/, "");
}

function globToRegExp(glob) {
  let expression = "^";
  for (const character of glob) {
    if (character === "*") {
      expression += ".*";
    } else if (character === "?") {
      expression += ".";
    } else {
      expression += character.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
    }
  }
  return new RegExp(`${expression}$`, "i");
}

export function hostMatches(pattern, hostname) {
  const normalizedPattern = normalizeHost(pattern);
  const normalizedHost = normalizeHost(hostname);
  if (!normalizedPattern || normalizedPattern === "*") {
    return true;
  }
  if (normalizedPattern.startsWith("*.")) {
    const suffix = normalizedPattern.slice(2);
    return normalizedHost === suffix || normalizedHost.endsWith(`.${suffix}`);
  }
  return normalizedHost === normalizedPattern;
}

export function pathMatches(pattern, pathname) {
  if (!pattern || pattern === "*") {
    return true;
  }
  const normalizedPattern = pattern.startsWith("/") ? pattern : `/${pattern}`;
  if (globToRegExp(normalizedPattern).test(pathname)) {
    return true;
  }
  return normalizedPattern.endsWith("/*") &&
    pathname === normalizedPattern.slice(0, -2);
}

export function rulePattern(rule) {
  if (rule.urlPattern) {
    return rule.urlPattern;
  }
  if (rule.hostPattern && rule.pathPattern) {
    return `${rule.hostPattern}${rule.pathPattern}`;
  }
  return "";
}

function patternParts(pattern) {
  const withoutScheme = pattern.trim().replace(/^[a-z]+:\/\//i, "");
  const slashIndex = withoutScheme.indexOf("/");
  if (slashIndex === -1) {
    return { hostPattern: withoutScheme, pathPattern: "/*" };
  }
  return {
    hostPattern: withoutScheme.slice(0, slashIndex),
    pathPattern: withoutScheme.slice(slashIndex)
  };
}

export function ruleSpecificity(rule) {
  const { hostPattern, pathPattern } = patternParts(rulePattern(rule));
  const hostScore = normalizeHost(hostPattern) === "*" ? 0 :
    normalizeHost(hostPattern).startsWith("*.") ? 1 : 2;
  const path = pathPattern || "";
  const literalCharacters = path.replace(/[*?]/g, "").length;
  return (hostScore * 1_000_000) + literalCharacters;
}

export function findMatchingRule(rawUrl, rules) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  if (!["http:", "https:"].includes(url.protocol)) {
    return null;
  }

  return rules
    .map((rule, index) => ({ rule, index }))
    .filter(({ rule }) => rule.enabled !== false)
    .filter(({ rule }) => {
      const pattern = rulePattern(rule);
      if (!pattern.trim()) {
        return false;
      }
      const { hostPattern, pathPattern } = patternParts(pattern);
      return hostMatches(hostPattern, url.hostname) &&
        pathMatches(pathPattern, url.pathname);
    })
    .sort((left, right) =>
      ruleSpecificity(right.rule) - ruleSpecificity(left.rule) ||
      left.index - right.index
    )[0]?.rule ?? null;
}
