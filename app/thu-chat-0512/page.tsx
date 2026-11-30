import {previewVoiceInvitation} from "../../lib/preview-voice-invitation";
export default function PreviewChat(){
  const host=process.env.VERCEL_URL;
  const card=host && previewVoiceInvitation("minh-vuong-0512","https://"+host);
  if(!card)return <main>Bản thử chỉ mở trong môi trường preview.</main>;
  const {text,buttons:[button]}=card.attachment.payload;
  return <main lang="vi" style={{maxWidth:480,margin:"3rem auto",padding:"1rem",fontFamily:"system-ui"}}><small>MESSENGER · HỘI THOẠI MẪU</small><h1>AI Sale · +1 Extra</h1><article style={{padding:20,border:"1px solid #888",borderRadius:18}}><p>{text}</p><a href={button.url}>{button.title}</a></article></main>;
}