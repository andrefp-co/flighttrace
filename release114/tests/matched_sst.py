"""Regression for the 200 mm block fixture exported from FlightTrace Flow. No solver required."""
from block_sst import prepare,extended,Path,ZipFile,json,sys
from tempfile import TemporaryDirectory
def verify(archive,outputs=None):
    with TemporaryDirectory() as temp,ZipFile(archive) as z:
        for name in extended:
            case=Path(temp)/name
            prepare(case,z,name)
            if name not in ('modified','edited8','edited10'):continue
            meta=json.loads((case/'FlightTrace.json').read_text())
            if outputs:
                other=Path(outputs)/('edit'+str(meta['conditions']['n']))
                assert meta['files']==json.loads((other/'FlightTrace.json').read_text())['files']
            print('Identical outer domain and solver controls',meta['conditions']['n'])
        (Path(temp)/'actual/system/blockMeshDict').write_text('perturbed')
        import shutil
        shutil.rmtree(Path(temp)/'edited10')
        try:prepare(Path(temp)/'edited10',z,'edited10')
        except ValueError as e:assert 'Mismatched baseline' in str(e)
        else:raise ValueError('Did not reject mismatched outer domain')
if __name__=='__main__':
    if not __debug__:raise RuntimeError('Run with assertions enabled')
    verify(*sys.argv[1:])
