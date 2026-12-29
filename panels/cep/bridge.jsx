function tinyHostCall(raw) {
 try {
 var req=JSON.parse(raw),m=req.method,p=req.p,project=app.project,s=project.activeSequence;
 function ok(data){return JSON.stringify({data:data});}
 function ms(t){return Math.round(t.seconds*1000);}
 if(m==='pick'){var f=File.openDialog(p.preset?'Choose WAV export preset':'Choose audio or video');return ok(f?f.fsName:null);}
 if(!s)throw Error('Open a sequence in Premiere.');
 var id=project.path+'/'+s.sequenceID;
 if(p.sequence&&id!==p.sequence)throw Error('Sequence changed. Refresh the panel.');
 if(m==='seek'){var pos=new Time();pos.seconds=p.time/1000;return ok(s.setPlayerPosition(pos.ticks));}
 if(m==='audio'){
 s.exportAsMediaDirect(p.path,p.preset,p.range?1:0);
 if(!new File(p.path).exists)throw Error('Audio export failed. Select a WAV preset.');
 return ok(p.path);
 }
 if(m==='place'){
 if(p.previous){
 var dest=s.videoTracks[p.track],old=dest.clips[0];
 if(dest.isLocked()||dest.clips.numItems!==1||old.projectItem.getMediaPath()!==p.previous||ms(old.start)!==0||ms(old.inPoint)!==0||Math.abs(ms(old.end)-p.end)>Number(s.timebase)/254016000||old.getSpeed()!==1||old.disabled)throw Error('Overlay was moved, trimmed, or replaced.');
 }
 var root=project.rootItem;
 if(!project.importFiles([p.path],true,root,false))throw Error('Import failed');
 var matches=root.findItemsMatchingMediaPath(p.path,true);
 if(!matches.length)throw Error('Cannot locate imported media.');
 if(p.format==='srt'){
 if(s.createCaptionTrack && s.createCaptionTrack(matches[0],0))return ok('Created an editable caption snapshot.');
 return ok('Drag the imported SRT to the start of your sequence.');
 }
 var video=s.videoTracks[p.track];
 if(!video||video.clips.numItems!==(p.previous?1:0)||video.isLocked()||(p.previous&&video.clips[0].projectItem.getMediaPath()!==p.previous))throw Error('Choose an empty unlocked video track.');
 video.overwriteClip(matches[0],'0');
 if(!video.clips.numItems||video.clips[0].projectItem.nodeId!==matches[0].nodeId)throw Error('Overlay placement failed.');
 return ok('Overlay placed on V'+(p.track+1));
 }
 var tracks=[],selected=[],sources=[];
 for(var i=0;i<s.audioTracks.numTracks;i++){
 var track=s.audioTracks[i];
 tracks.push('A'+(i+1)+' · '+track.name+(track.isMuted()?' (muted)':''));
 if(track.isMuted())continue;
 for(var j=0;j<track.clips.numItems;j++){
 var c=track.clips[j],sel=c.isSelected();
 if(c.disabled)continue;
 if(sel)selected.push([i,ms(c.start),ms(c.end),ms(c.inPoint),c.projectItem.nodeId]);
 if(m!=='clips'||(p.track!=null?p.track!==i:!sel))continue;
 if(c.isSpeedReversed()||!c.projectItem.getMediaPath())throw Error('Use sequence mixdown for reversed or nested clips.');
 sources.push({path:c.projectItem.getMediaPath(),at:ms(c.start),offset:ms(c.inPoint),duration:ms(c.end)-ms(c.start),speed:c.getSpeed()});
 }
 }
 if(m==='clips')return ok(sources);
 return ok({id:id,name:s.name,tracks:tracks,videos:s.videoTracks.numTracks,selection:JSON.stringify(selected),duration:Math.round(Number(s.end)/254016000),playhead:ms(s.getPlayerPosition()),range:[ms(s.getInPointAsTime()),ms(s.getOutPointAsTime())],video:{width:s.frameSizeHorizontal,height:s.frameSizeVertical},ticks:s.timebase});
 }catch(err){return JSON.stringify({error:String(err)});}
}
