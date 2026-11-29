#!/usr/bin/env python3
"""Search Wikimedia Commons for audio files and show licence + URL.

usage: commons_search.py "Pachelbel Canon" [...]
"""
import json, sys, urllib.parse, urllib.request

UA = 'WinterStudioPlaylist/1.0 (personal non-commercial page; kylee2329@gmail.com)'


def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    return json.loads(urllib.request.urlopen(req, timeout=60).read().decode())


def search(q, limit=12):
    u = ('https://commons.wikimedia.org/w/api.php?action=query&list=search'
         '&srsearch=' + urllib.parse.quote(q + ' filetype:audio') +
         '&srnamespace=6&srlimit=%d&srprop=size&format=json' % limit)
    return [x['title'] for x in get(u).get('query', {}).get('search', [])]


def info(titles):
    out = []
    for i in range(0, len(titles), 10):
        chunk = titles[i:i + 10]
        u = ('https://commons.wikimedia.org/w/api.php?action=query&titles=' +
             urllib.parse.quote('|'.join(chunk)) +
             '&prop=imageinfo&iiprop=url|size|mime|extmetadata&format=json')
        d = get(u)
        for page in d['query']['pages'].values():
            ii = (page.get('imageinfo') or [{}])[0]
            em = ii.get('extmetadata', {})
            out.append(dict(
                title=page['title'],
                mime=ii.get('mime'),
                size=ii.get('size'),
                url=ii.get('url'),
                dur=ii.get('duration'),
                lic=em.get('LicenseShortName', {}).get('value'),
                artist=(em.get('Artist', {}).get('value') or '')[:160],
                desc=(em.get('ImageDescription', {}).get('value') or '')[:160],
            ))
    return out


if __name__ == '__main__':
    for q in sys.argv[1:]:
        print('##', q)
        try:
            rows = info(search(q))
        except Exception as e:
            print('  ERR', e)
            continue
        for r in rows:
            if not (r['mime'] or '').startswith('audio'):
                continue
            mb = (r['size'] or 0) / 1e6
            print('  %-70s %6.1fMB %s | %s' % (
                r['title'][5:][:70], mb, r['lic'], (r['artist'] or '').replace('\n', ' ')[:70]))
            print('     ', r['url'])
