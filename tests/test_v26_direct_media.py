import io, json, shutil, subprocess, tempfile, unittest, sys
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import integrations as ext
class Response(io.BytesIO):
    def __init__(self,data,size=None):
        super().__init__(data); self.headers={'Content-Length':str(len(data) if size is None else size)}
class DirectMedia(unittest.TestCase):
    def test_url_validation(self):
        for value in ['http://clips.kick.com/clips/a','https://clips.kick.com.evil.example/clips/a','https://clips.kick.com@localhost/clips/a','https://clips.kick.com/other/a']:
            with self.assertRaises(ValueError):ext.public_clip_media(value)
    def test_truncated(self):
        with tempfile.TemporaryDirectory() as temp, patch.object(ext.PROVIDER_OPENER,'open',return_value=Response(b'fake',99)):
            with self.assertRaisesRegex(RuntimeError,'Incomplete'):ext.direct_clip_media('https://clips.kick.com/clips/a.mp4',Path(temp)/'out.mp4',shutil.which('ffmpeg'))
    @unittest.skipUnless(shutil.which('ffmpeg') and shutil.which('ffprobe'),'ffmpeg required')
    def test_direct_mp4_and_hls_with_audio(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp); source=root/'input.mp4'; hls=root/'playlist.m3u8'; dest=root/'out.mp4'
            ffmpeg=shutil.which('ffmpeg');subprocess.run([ffmpeg,'-v','error','-f','lavfi','-i','testsrc2=size=160x90:rate=25','-f','lavfi','-i','sine=frequency=440','-t','2','-c:v','libx264','-g','25','-c:a','aac',str(source)],check=True)
            subprocess.run([ffmpeg,'-v','error','-i',str(source),'-c','copy','-hls_time','1','-hls_list_size','0',str(hls)],check=True)
            urls={'https://clips.kick.com/clips/test/'+p.name:p.read_bytes() for p in root.iterdir() if p.is_file()}
            def open_url(request,timeout):return Response(urls[request.full_url])
            with patch.object(ext.PROVIDER_OPENER,'open',side_effect=open_url):
                for filename in ('input.mp4','playlist.m3u8'):
                    ext.kick_import('https://kick.com/xqc/clips/clip_test',{'NSTUDIO_FFMPEG':ffmpeg},dest,media_url='https://clips.kick.com/clips/test/'+filename)
                    streams=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(dest)]))['streams']
                    self.assertEqual({s['codec_name'] for s in streams},{'h264','aac'})
                    subprocess.run([ffmpeg,'-v','error','-i',str(dest),'-f','null','-'],check=True);dest.unlink()
if __name__=='__main__':unittest.main()
