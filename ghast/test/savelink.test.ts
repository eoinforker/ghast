// ghast://save — a link handed to Ghast from outside (the extension, a Shortcut, any app),
// with an optional why. Only a web address is kept; every other shape is dropped, because a
// link comes from outside and must never choose a scheme the archive would then run.
import { describe, expect, it } from 'vitest';
import { parseSaveLink } from '../src/core/update';

describe('ghast://save', () => {
  it('reads a web address, and the why that came with it', () => {
    expect(parseSaveLink('ghast://save?url=https%3A%2F%2Fexample.com%2Fa%3Fb%3D1'))
      .toEqual({ url: 'https://example.com/a?b=1' });
    expect(parseSaveLink('ghast://save?url=http://example.com&why=The%20grid%20holds'))
      .toEqual({ url: 'http://example.com', why: 'The grid holds' });
  });

  it('keeps only http and https, so a link cannot pick a scheme', () => {
    expect(parseSaveLink('ghast://save?url=javascript%3Aalert(1)')).toBeNull();
    expect(parseSaveLink('ghast://save?url=file%3A%2F%2F%2Fetc%2Fpasswd')).toBeNull();
    expect(parseSaveLink('ghast://save?url=data%3Atext%2Fhtml%2Cx')).toBeNull();
    expect(parseSaveLink('ghast://save?url=example.com')).toBeNull();
  });

  it('drops anything that is not a save link, or is too long to be one', () => {
    expect(parseSaveLink('ghast://room/mira/type')).toBeNull();
    expect(parseSaveLink('ghast://save')).toBeNull();
    expect(parseSaveLink('ghast://save?url=')).toBeNull();
    expect(parseSaveLink(`ghast://save?url=https://example.com/${'a'.repeat(1600)}`)).toBeNull();
    expect(parseSaveLink('https://example.com')).toBeNull();
  });

  it('takes a why as one line, not a paragraph', () => {
    const why = 'a'.repeat(400);
    const got = parseSaveLink(`ghast://save?url=https://example.com&why=${why}`);
    expect(got?.why).toHaveLength(280);
  });
});
