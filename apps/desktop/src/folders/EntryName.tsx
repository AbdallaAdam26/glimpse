import './entryName.css'

export function EntryName({ name }: { name: string }) {
  const tail = name.match(/[a-zA-Z0-9._-]{1,8}$/)?.[0]
  if (!tail || name.length <= 12) return <bdi>{name}</bdi>
  return <bdi className="entry-name"><span>{name.slice(0, -tail.length)}</span>{tail}</bdi>
}
