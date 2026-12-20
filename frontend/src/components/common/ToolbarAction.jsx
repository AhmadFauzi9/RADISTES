'use client';

import {forwardRef,useEffect,useRef} from 'react';
import {createPortal} from 'react-dom';
import useAppDialog from './useAppDialog';
import {runToolbarAction,toolbarBlockedReason} from '@/lib/toolbarActionGuard.mjs';

const ToolbarAction = forwardRef(function ToolbarAction({disabled,blockedReason,onClick,children,type='button',...props},ref) {
  const dialog=useAppDialog();
  const clicked=useRef(null),noticeOpen=Boolean(dialog.modal);
  useEffect(()=>{
    if(!noticeOpen)return;
    return()=>{if(clicked.current?.isConnected)clicked.current.focus();};
  },[noticeOpen]);
  return <>
    <button {...props} ref={ref} type={type} data-action-blocked={disabled ? true : undefined}
      onClick={event=>runToolbarAction(event,{
        blocked:disabled,
        reason:blockedReason||toolbarBlockedReason([]),
        notify:message=>{clicked.current=event.currentTarget;dialog.open({title:'Tindakan belum dapat dilakukan',message,confirmLabel:'Tutup',hideCancel:true});},
        action:onClick,
      })}>
      {children}
    </button>
    {dialog.modal&&createPortal(
      <div onSubmit={event=>event.stopPropagation()} onClick={event=>event.stopPropagation()}>{dialog.modal}</div>,
      document.body,
    )}
  </>;
});

export default ToolbarAction;
