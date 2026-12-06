"""Pre-push safety net: block a push that would publish a private term.

Called by scripts/hooks/pre-push with git's pre-push lines on stdin
("<local ref> <local sha> <remote ref> <remote sha>"). It checks two things:
  1. Every commit being pushed (messages and diffs) for the private terms from
     banned-terms.local.txt or the BANNED_TERMS variable. Hits are masked.
  2. The full validator on the working tree.
Exits 1 to stop the push. Bypass only on purpose: git push --no-verify.
"""
import pathlib
import subprocess
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import validate  # noqa: E402  (loads the private terms; does not run the checks)

ZERO = '0' * 40


def git(*args):
    return subprocess.run(['git', *args], capture_output=True, text=True, encoding='utf-8',
                          errors='replace', check=True, cwd=validate.ROOT).stdout


def pushed_text(lines):
    """Commit messages and patches for everything the push would add to the remote."""
    out = []
    for line in lines:
        parts = line.split()
        if len(parts) != 4 or parts[1] == ZERO:  # malformed or a branch deletion
            continue
        local_sha, remote_sha = parts[1], parts[3]
        rng = [local_sha, '--not', '--remotes'] if remote_sha == ZERO else [f'{remote_sha}..{local_sha}']
        out.append(git('log', '-p', '--format=commit %h%n%B', *rng))
    return '\n'.join(out)


def main():
    hits = []
    if not validate.TERMS:
        print('pre-push: warning, no private terms loaded (banned-terms.local.txt missing); name check skipped')
    else:
        commit = '?'
        for line in pushed_text(sys.stdin.read().splitlines()).splitlines():
            if line.startswith('commit '):
                commit = line.split()[1]
            masked = validate.banned_hits(line)
            if masked is not None:
                hits.append(f'  {commit}: {masked.strip()[:100]}')
    if hits:
        print(f'pre-push: blocked, {len(hits)} line(s) in the pushed commits contain a private term (masked):')
        print('\n'.join(hits[:20]))
        print('Remove the term, amend or rebase the commits, then push again.')
        return 1
    result = subprocess.run([sys.executable, '-I', '-X', 'utf8', str(validate.ROOT / 'scripts' / 'validate.py')])
    if result.returncode:
        print('pre-push: blocked, validate.py failed (see above).')
        return 1
    print('pre-push: OK')
    return 0


if __name__ == '__main__':
    sys.exit(main())
