import io, json, shutil, subprocess, tempfile, threading, time, unittest, sys
from urllib.error import HTTPError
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
class ParallelPieces(unittest.TestCase):
    """Kick needs about a second for each piece of a fresh clip (1 Jan 2027: a 3 minute clip took over a minute)."""
    def download(self,answer,count=24):
        base='https://clips.kick.com/clips/test/'
        playlist='#EXTM3U\n'+''.join(f'#EXTINF:4,\n{i}.ts\n' for i in range(count))+'#EXT-X-ENDLIST\n'
        joined=[]
        def open_url(request,timeout):
            name=request.full_url.removeprefix(base)
            return Response(playlist.encode()) if name=='playlist.m3u8' else answer(int(name.removesuffix('.ts')))
        def fake_ffmpeg(cmd,**_):
            joined.append(Path(cmd[cmd.index('-i')+1]).read_bytes())
            Path(cmd[-1]).write_bytes(b'\0\0\0\x18ftypisom'+b'\0'*32)
            return subprocess.CompletedProcess(cmd,0,b'',b'')
        with tempfile.TemporaryDirectory() as temp, patch.object(ext.PROVIDER_OPENER,'open',side_effect=open_url), patch.object(ext.subprocess,'run',side_effect=fake_ffmpeg):
            ext.direct_clip_media(base+'playlist.m3u8',Path(temp)/'out.mp4','ffmpeg')
        return joined[0]
    def piece(self,i): return b'%04d'%i*100
    def test_side_by_side_and_in_order(self):
        lock=threading.Lock();active=peak=0
        def answer(i):
            nonlocal active,peak
            with lock: active+=1;peak=max(peak,active)
            time.sleep(.03 if i%2 else .06)
            with lock: active-=1
            return Response(self.piece(i))
        self.assertEqual(self.download(answer),b''.join(map(self.piece,range(24))))
        self.assertGreater(peak,3);self.assertLessEqual(peak,ext.CLIP_WORKERS)
        self.assertEqual(ext.IMPORT_PROGRESS,{'done':24,'total':24})
    def test_one_hiccup_is_retried(self):
        failed=set()
        def answer(i):
            if i==5 and i not in failed: failed.add(i);raise HTTPError('https://clips.kick.com/x',503,'busy',{},io.BytesIO())
            return Response(self.piece(i))
        self.assertEqual(self.download(answer),b''.join(map(self.piece,range(24))))
    def test_lost_piece_stops_the_clip(self):
        asked=[]
        def answer(i):
            asked.append(i)
            if i==2: raise HTTPError('https://clips.kick.com/x',404,'gone',{},io.BytesIO())
            time.sleep(.02);return Response(self.piece(i))
        with self.assertRaises(HTTPError): self.download(answer,200)
        self.assertLess(len(asked),60)
    def test_size_limit_counts_all_pieces(self):
        with patch.object(ext,'MAX_CLIP',2000), self.assertRaisesRegex(RuntimeError,'limit'): self.download(lambda i:Response(self.piece(i)))
if __name__=='__main__':unittest.main()
