"""Project the actual R4 rows and HL7 Canada's pinned differential into the lab."""
import hashlib
import json
from pathlib import Path
from urllib.request import urlopen

CA = 'HL7-Canada/ca-baseline'
REV = 'c3c630dc1c94e5c0d002cd123d2e4afabb101ae6'
SOURCE = 'input/resources/structuredefinition-profile-medicationrequest.json'
R4 = 'https://hl7.org/fhir/R4/medicationrequest'


def get(url):
    with urlopen(url, timeout=30) as response:
        return response.read()


def profile():
    raw = get(R4 + '.profile.json')
    assert hashlib.sha256(raw).hexdigest() == 'eee87fafe924726c561f323f43341794c1baa9c6a2cb4c42ae2a6da5a3134cdd'
    rows = {}
    for e in json.loads(raw)['snapshot']['element']:
        if e['path'].count('.') != 1:
            continue
        name = e['path'].split('.')[1]
        rows[name] = dict(definition=e['definition'], url=R4 + '-definitions.html#' + e['path'].replace('[x]', '_x_'))
        if name == 'subject':
            rows[name]['targets'] = [t.split('/')[-1] for t in e['type'][0]['targetProfile']]
    source = get(f'https://raw.githubusercontent.com/{CA}/{REV}/{SOURCE}').decode()
    ca = json.loads(source)
    subject = next(e for e in ca['differential']['element'] if e['path'] == 'MedicationRequest.subject')
    targets = subject['type'][0]['targetProfile']
    assert ca['status'] == 'draft' and targets == ['http://hl7.org/fhir/ca/baseline/StructureDefinition/profile-patient']
    start = source[:source.index('"id": "MedicationRequest.subject"')].count('\n') + 1
    end = source[:source.index(targets[0], source.index('"id": "MedicationRequest.subject"'))].count('\n') + 1
    url = f'https://github.com/{CA}/blob/{REV}/{SOURCE}#L{start}-L{end}'
    return dict(release="R" + json.loads(raw)["fhirVersion"].split(".")[0], fields=rows, canada=dict(url=url, status=ca['status'], targetProfile=targets[0], targets=['Patient']))


if __name__ == '__main__':
    data = profile()
    Path('site/data/profile.json').write_text(json.dumps(data, indent=2) + '\n', encoding='utf8')
    print(data['fields']['subject'], data['canada'])
