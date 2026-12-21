import io,json,shutil,subprocess,tempfile,unittest,sys
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import integrations as ext
BASE='https://clips.kick.com/clips/fixture/'
CLIP='https://kick.com/xqc/clips/clip_test'
class Response(io.BytesIO):
 def __init__(self,data,status=200,headers=None):
  super().__init__(data);self.status=status;self.headers={'Content-Length':str(len(data)),**(headers or {})}
class Kick27(unittest.TestCase):
 def test_metadata_resolution(self):
  payload={'data':{'clip':{'id':'clip_test','privacy':'public','channel':{'slug':'xqc'},'playback_url':{'hls':BASE+'master.m3u8'},'video_url':BASE+'other.mp4'}}}
  self.assertEqual(ext.clip_sources(payload,'clip_test','xqc'),[BASE+'master.m3u8',BASE+'other.mp4'])
  self.assertEqual(ext.clip_sources(payload,'clip_other','xqc'),[])
  payload['data']['clip']['privacy']='private';self.assertEqual(ext.clip_sources(payload,'clip_test','xqc'),[])
 def test_stale_feed_refresh_and_fallback(self):
  with tempfile.TemporaryDirectory() as t:
   path=Path(t)/'out.mp4'
   with patch.object(ext,'direct_clip_media',side_effect=[RuntimeError('Incomplete Kick media transfer.'),None]) as direct, patch.object(ext,'request_json',return_value={'clip':{'id':'clip_test','playback_url':BASE+'fresh.m3u8'}}),patch.object(ext.subprocess,'run') as command:
    ext.kick_import(CLIP,{},path,media_url=BASE+'stale.m3u8');self.assertEqual([c.args[0] for c in direct.call_args_list],[BASE+'stale.m3u8',BASE+'fresh.m3u8']);command.assert_not_called()
 def test_error_contains_real_stage(self):
  with tempfile.TemporaryDirectory() as t,patch.object(ext,'direct_clip_media',side_effect=RuntimeError('Incomplete Kick media transfer.')),patch.object(ext,'request_json',return_value={}),patch.object(ext.subprocess,'run',return_value=subprocess.CompletedProcess([],1,b'',b'ERROR: Requested format is not available')):
   with self.assertRaisesRegex(RuntimeError,r'Incomplete Kick media transfer.*no public playback URL.*No usable video format'):ext.kick_import(CLIP,{},Path(t)/'out.mp4',media_url=BASE+'stale.m3u8')
 @unittest.skipUnless(shutil.which('ffmpeg') and shutil.which('ffprobe'),'ffmpeg required')
 def test_actual_separate_audio_and_range_fmp4(self):
  with tempfile.TemporaryDirectory() as t:
   root=Path(t); ff=shutil.which('ffmpeg')
   # Independent H.264 and AAC streams; FFmpeg emits a single-file fMP4 HLS playlist with byte ranges.
   for name,source,opts in [('video','testsrc2=size=160x90:rate=25',['-c:v','libx264','-g','25','-an']),('audio','sine=frequency=660:sample_rate=48000',['-c:a','aac','-vn'])]:
    subprocess.run([ff,'-v','error','-f','lavfi','-i',source,'-t','3',*opts,'-f','hls','-hls_time','1','-hls_list_size','0','-hls_segment_type','fmp4','-hls_flags','single_file','-hls_segment_filename',str(root/(name+'.mp4')),str(root/(name+'.m3u8'))],check=True)
   (root/'master.m3u8').write_text('#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",DEFAULT=YES,URI="audio.m3u8"\n#EXT-X-STREAM-INF:BANDWIDTH=1000,AUDIO="a"\nvideo.m3u8\n')
   fixtures={BASE+p.name:p.read_bytes() for p in root.iterdir()};seen=[]
   def request(req,timeout):
    data=fixtures[req.full_url];range_header=req.get_header('Range');seen.append((req.full_url,range_header))
    if range_header:
     a,b=map(int,range_header.removeprefix('bytes=').split('-'));return Response(data[a:b+1],206,{'Content-Range':f'bytes {a}-{b}/{len(data)}'})
    return Response(data)
   with patch.object(ext.PROVIDER_OPENER,'open',side_effect=request):
    dest=root/'out.mp4';ext.kick_import(CLIP,{'NSTUDIO_FFMPEG':ff},dest,media_url=BASE+'master.m3u8')
   streams=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(dest)]))['streams'];self.assertEqual({x['codec_name'] for x in streams},{'h264','aac'});self.assertGreater(len([r for _,r in seen if r]),4)
   subprocess.run([ff,'-v','error','-i',str(dest),'-f','null','-'],check=True)
   audio=subprocess.check_output([ff,'-v','error','-i',str(dest),'-map','0:a','-f','s16le','-']);self.assertGreater(len(audio),100000);self.assertTrue(any(audio))
if __name__=='__main__':unittest.main()
