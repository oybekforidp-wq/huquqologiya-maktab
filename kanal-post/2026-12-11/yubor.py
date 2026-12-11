# Ishlatish: py -3.12 yubor.py <BOT_TOKEN fayli yoki env TG_BOT_TOKEN>
# Kanalga 1 kazus (rasm+caption) va 3 ta quiz yuboradi. Faqat standart kutubxona.
import json, os, sys, pathlib, urllib.request, uuid
D = pathlib.Path(__file__).parent
tok = os.environ.get("TG_BOT_TOKEN") or pathlib.Path(sys.argv[1]).read_text().strip()
P = json.loads((D / "post.json").read_text(encoding="utf-8"))
API = f"https://api.telegram.org/bot{tok}/"
def call(m, data):
    r = urllib.request.Request(API + m, data=json.dumps(data).encode(), headers={"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(r))
def photo(chat, path, caption):
    b = uuid.uuid4().hex; body = b""
    for k, v in (("chat_id", chat), ("caption", caption), ("parse_mode", "HTML")):
        body += f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
    body += f'--{b}\r\nContent-Disposition: form-data; name="photo"; filename="kazus.png"\r\nContent-Type: image/png\r\n\r\n'.encode() + (D / path).read_bytes() + f"\r\n--{b}--\r\n".encode()
    r = urllib.request.Request(API + "sendPhoto", data=body, headers={"Content-Type": f"multipart/form-data; boundary={b}"})
    return json.load(urllib.request.urlopen(r))
c = P["chat_id"]
r = photo(c, P["kazus"]["photo"], P["kazus"]["caption"]); print("kazus", r["ok"], r["result"]["message_id"])
for q in P["quizzes"]:
    r = call("sendPoll", {"chat_id": c, "question": q["question"], "options": [{"text": o} for o in q["options"]], "type": "quiz",
                          "is_anonymous": True, "correct_option_id": q["correct_option_id"], "explanation": q["explanation"]})
    print("quiz", r["ok"], r["result"]["message_id"])
