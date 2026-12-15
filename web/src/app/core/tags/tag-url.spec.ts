import { TagUrlSerializer } from './tag-url';

const urls = new TagUrlSerializer();
const tagOf = (url: string) => urls.parse(url).queryParams['tag'];

describe('tag address', () => {
  it('writes ?tag=trip=lviv unencoded and reads it back', () => {
    const tree = urls.parse('/entries?tag=trip=lviv');
    expect(tree.queryParams['tag']).toBe('trip=lviv');
    expect(urls.serialize(tree)).toBe('/entries?tag=trip=lviv');
  });

  it('keeps a value with & or = whole through a round trip', () => {
    for (const value of ['a&b', 'a=b', 'x=y&z=1', 'a b+c%d']) {
      const text = `trip=${value}`;
      const tree = urls.parse('/entries');
      tree.queryParams['tag'] = text;
      const written = urls.serialize(tree);
      expect(written.startsWith('/entries?tag=trip=')).toBe(true);
      expect(tagOf(written)).toBe(text);
    }
  });

  it('leaves other parameters as they are', () => {
    const tree = urls.parse('/entries?other=a%3Db&tag=k=v');
    expect(urls.serialize(tree)).toBe('/entries?other=a%3Db&tag=k=v');
  });
});

describe('repeated tag parameters', () => {
  it('writes every tag unencoded', () => {
    const tree = urls.parse('/entries');
    tree.queryParams['tag'] = ['trip=lviv', 'owner=A'];
    expect(urls.serialize(tree)).toBe('/entries?tag=trip=lviv&tag=owner=A');
  });
});
