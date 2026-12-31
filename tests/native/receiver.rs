//! Local regression harness. The core crate performs every content and time write.
use localsend::http::server::common::save::FileUploadTarget;
use localsend::http::server::v2::{PrepareUploadDecisionV2,ServerEventV2};
use localsend::http::server::web::{WebMode,WebConfig,WebPages};
use localsend::http::server::{start_with_port,ServerConfigV2};
use localsend::http::state::ClientInfo;
use std::{collections::HashSet, io::{self, Write},path::PathBuf,time::Duration};
use tokio::sync::{mpsc,oneshot};

#[tokio::main(flavor="current_thread")]
async fn main() {
    let args:Vec<_>=std::env::args().collect();
    assert_eq!(args.len(),3);
    let dir=PathBuf::from(&args[2]).canonicalize().unwrap();
    assert!(dir.is_dir() && dir.read_dir().unwrap().next().is_none());
    let html=match args[1].as_str(){
        "before"=>Some(include_str!("../../../../before.html").to_string()),
        "after"=>None,
        _=>panic!("arm"),
    };
    let web=WebConfig { mode:WebMode::Upload, pages:WebPages {upload_html:html,..Default::default()}, ..Default::default() };
    let (event_tx,mut events)=mpsc::channel::<ServerEventV2>(16);
    let (stop,rx)=oneshot::channel();
    let handle=start_with_port(0,None,ClientInfo{
        alias:"Test fixture".into(),version:"2.2".into(),device_model:Some("Rust".into()),
        device_type:None,token:"fixture".into()
    },None,Some(ServerConfigV2{pin:None,verify_checksums:true,event_tx}),web,rx).await.unwrap();
    println!("READY {}",handle.port());
    io::stdout().flush().unwrap();
    let mut completed=Vec::new();
    let mut seen=HashSet::new();
    let mut phase=0;
    let mut ended=0;
    let mut records=Vec::new();
    let deadline=tokio::time::sleep(Duration::from_secs(90));
    tokio::pin!(deadline);
    loop {
        tokio::select!{
            _=&mut deadline=>panic!("fixture timed out"),
            _=tokio::time::sleep(Duration::from_millis(60)), if dir.join("DONE").is_file()=>break,
            msg=events.recv()=>match msg.expect("event channel closed"){
                ServerEventV2::PrepareUpload{files,decision_tx,..}=>{
                    let ok=match phase{
                        0=>files.len()==1 && files.get("0").is_some_and(|f|f.file_name=="dated.txt" && f.size==10),
                        1=>files.len()==2 && files.get("0").is_some_and(|f|f.file_name=="time.bin" && f.size==1)
                          && files.get("1").is_some_and(|f|f.file_name=="epoch.bin" && f.size==1),
                        _=>false,
                    };
                    let decision=if ok{
                        phase+=1;
                        PrepareUploadDecisionV2::Accept(files.keys().cloned().collect())
                    }else{PrepareUploadDecisionV2::Decline};
                    assert!(decision_tx.send(decision).is_ok());
                }
                ServerEventV2::FileUpload{file,target_tx,..}=>{
                    let name=match file.file_name.as_str(){
                        "dated.txt"=>"dated.txt","time.bin"=>"time.bin","epoch.bin"=>"epoch.bin",
                        _=>panic!("unrecognized fixture")
                    };
                    assert!(seen.insert(name));
                    let path=dir.join(name);
                    assert!(!path.exists());
                    let (result_tx,result_rx)=oneshot::channel();
                    assert!(target_tx.send(FileUploadTarget::Path{path,result_tx,progress_tx:None}).is_ok());
                    completed.push(result_rx);
                    let t=file.metadata.and_then(|m|m.modified);
                    records.push(serde_json::json!({"name":name,"size":file.size,"modified":t}));
                }
                ServerEventV2::SessionEnd{..}=>ended+=1,
                ServerEventV2::ListenerFailed{..}=>panic!("listener failed"),
                _=>{}
            },
            _=tokio::time::sleep(Duration::from_millis(80))=>{}
        }
    }
    assert_eq!(phase,2);
    assert_eq!(ended,2);
    assert_eq!(seen.len(),3);
    for rx in completed {rx.await.unwrap().unwrap();}
    let _=stop.send(());
    handle.wait_stopped().await;
    println!("{}",serde_json::json!({"prepared":phase,"ended":ended,"files":records}));
}
