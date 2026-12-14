"""Rebuild the paragraph index from the published versions. No model input from the cases."""
import json
import sys
import time
from pathlib import Path
from urllib.request import urlopen
from bs4 import BeautifulSoup

PAGES = {
    'H': ('http', 'https://hl7.org/fhir/R4/http.html', 58, 412),
    'S': ('search', 'https://hl7.org/fhir/R4/search.html', 15, 496),
    'U': ('us', 'https://hl7.org/fhir/us/core/STU6.1/general-requirements.html', 84, 107),
    'B': ('bulk', 'https://hl7.org/fhir/uv/bulkdata/STU2/export.html', 44, 164)
}


def index():
    for prefix, (name, url, start, end) in PAGES.items():
        if len(sys.argv) > 1:
            raw = (Path(sys.argv[1]) / (name + '.html')).read_bytes()
        else:
            time.sleep(1)
            raw = urlopen(url, timeout=40).read()
        soup = BeautifulSoup(raw.decode(), 'html.parser')
        number = 0
        section = link = ''
        for node in soup.select('h2,h3,h4,h5,p,li,tr,pre'):
            if node.find_parent(['li', 'tr', 'pre', 'footer', 'nav']):
                continue
            words = ' '.join(node.get_text(' ', strip=True).split())
            if not words:
                continue
            number += 1
            if node.name.startswith('h'):
                section = words
                anchor = node.select_one('a.self-link')
                link = anchor['href'].split('#')[-1] if anchor else node.get('id', '')
            if start <= number <= end:
                yield prefix + str(number), dict(section=section, url=url + ('#' + link if link else ''), text=words)


if __name__ == '__main__':
    Path('site/data/clauses.json').write_text(json.dumps(dict(index()), ensure_ascii=False, indent=1) + '\n',
                                              encoding='utf8')
