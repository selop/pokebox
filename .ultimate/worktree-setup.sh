# Prepares a fresh git worktree for Ultimate's branches and lander.
# ULTIMATE_SOURCE is the main checkout. Safe to repeat.

bun install --frozen-lockfile

[ -f .env ] || cp "$ULTIMATE_SOURCE/.env" .env

# Card set assets are git-ignored and large (about 1.5 GB): link them, don't copy.
for dir in "$ULTIMATE_SOURCE"/public/*_en; do
  [ -d "$dir" ] || continue
  name=$(basename "$dir")
  [ -e "public/$name" ] || ln -s "$dir" "public/$name"
done
