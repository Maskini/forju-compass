"use client";
import {useEffect,useState} from 'react';
import './chat-answer.css';

/** One persistent bubble for waiting, incoming sentences and the final answer. */
export function ChatAnswer({text,pending,language,className=''}:{text:string;pending:boolean;language:'de'|'en';className?:string}) {
  const [slow,setSlow]=useState(false);
  useEffect(()=>{
    if(!pending)return;
    const timer=setTimeout(()=>setSlow(true),8000);
    return()=>clearTimeout(timer);
  },[pending]);
  const en=language==='en';
  const status=slow&&!text?(en?'This is taking a little longer…':'Das dauert gerade etwas länger …')
    :(en?'Compass is responding…':'Compass antwortet …');
  return <p className={`compass-reply ${className}`} aria-busy={pending}>
    {text&&<span className="compass-reply-text">{text}</span>}
    {pending&&<span className={text?'compass-response-status is-streaming':'compass-response-status'} role="status" aria-live="polite">
      <span className={text?'compass-status-sr':''}>{status}</span>
      <span className="compass-typing" aria-hidden="true"><span/><span/><span/></span>
    </span>}
  </p>;
}
