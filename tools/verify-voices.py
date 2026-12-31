# Checks every voice line says its script text: transcribes each file locally with whisper.cpp
# (whisper-cli) and flags any line under 85% word match. usage: python3 tools/verify-voices.py [names...]
import json, os, re, subprocess, sys, difflib, tempfile
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
S=json.load(open(root+'/src/script.json'))
only=sys.argv[1:]
norm=lambda t: re.sub(r'[^a-z ]','',t.lower().replace('-',' ')).split()
bad=0
for who,lines in S['lines'].items():
  for k,text in lines.items():
    name=f"{who}_{k}"
    if only and name not in only: continue
    wav=tempfile.mktemp(suffix='.wav')
    subprocess.run(['ffmpeg','-loglevel','error','-y','-i',f"{root}/assets/voice/{name}.mp3",'-ar','16000','-ac','1',wav],check=True)
    got=subprocess.run(['whisper-cli','-m',os.environ.get('WHISPER_MODEL', os.path.expanduser('~/.cache/whisper/ggml-large-v3-turbo-q5_0.bin')),'-f',wav,'-nt','-np'],capture_output=True,text=True).stdout.strip()
    os.unlink(wav)
    r=difflib.SequenceMatcher(None,norm(text),norm(got)).ratio()
    if r<0.85 or only: bad+= r<0.85; print(f'{r:.2f} {name}: want "{text}" got "{got}"')
print('low matches:',bad)
