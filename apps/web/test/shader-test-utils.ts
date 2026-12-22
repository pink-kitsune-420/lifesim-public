/** Resolve `#ifdef` / `#ifndef` / `#if !defined(...)` blocks for a given set of active defines. */
export function preprocessDefines(src: string, defines: Set<string>): string {
  const out: string[] = [];
  const stack: boolean[] = [];
  for (const line of src.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.startsWith('#ifdef ')) {
      const name = trimmed.slice(7).trim();
      stack.push(defines.has(name));
      continue;
    }
    if (trimmed.startsWith('#ifndef ')) {
      const name = trimmed.slice(8).trim();
      stack.push(!defines.has(name));
      continue;
    }
    if (trimmed.startsWith('#if !defined(STUDIO_CAVITY) && !defined(STUDIO_APPENDAGE)')) {
      stack.push(!defines.has('STUDIO_CAVITY') && !defines.has('STUDIO_APPENDAGE'));
      continue;
    }
    if (trimmed.startsWith('#if ')) {
      stack.push(true);
      out.push(line);
      continue;
    }
    if (trimmed.startsWith('#else')) {
      if (stack.length) stack[stack.length - 1] = !stack[stack.length - 1];
      else out.push(line);
      continue;
    }
    if (trimmed.startsWith('#endif')) {
      stack.pop();
      continue;
    }
    if (stack.every(Boolean)) out.push(line);
  }
  return out.join('\n');
}
