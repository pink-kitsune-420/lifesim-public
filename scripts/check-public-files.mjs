// Check the index, including files staged with git add -f. Only apply repository ignore rules.
import { execFileSync } from 'node:child_process';

const paths = execFileSync('git', ['ls-files', '--cached', '--ignored', '--exclude-per-directory=.gitignore', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter(Boolean);

if (paths.length) {
  console.error('These tracked files match repository ignore rules:');
  for (const path of paths) console.error('  ' + JSON.stringify(path));
  console.error('Keep local files out of the index, or add a narrow .gitignore exception for an intended public file.');
  process.exitCode = 1;
}
