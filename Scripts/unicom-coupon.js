// Only the last foreground session is used. No credentials in logs.
(async function () {
  const store=$persistentStore, key='unicom.coupon.v1.', mode=String($argument)
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  const now=()=>new Date(Date.now()+28800000).toISOString().slice(0,19).replace('T',' ')
  const slot=now().slice(0,10)+' '+mode+':00:00'
  const notify=msg=>$notification.post('联通10元话费抵扣券','',msg)
  const save=(k,v)=>{if(!store.write(v,key+k)) throw Error('store')}
  let sent=false
  try {
    if(mode==='capture'){
      const d=JSON.parse($response.body)
      if(d.status!=='0000'||!Array.isArray(d.data?.datails?.tabItems))return
      const h={}
      for(const [name,value] of Object.entries($request.headers)){
        const k=name.toLowerCase()
        if(['cookie','user-agent'].includes(k))h[k]=[].concat(value).join('; ')
      }
      if(!h.cookie||!h['user-agent'])return notify('未读到登录信息，请重新进入抢兑页')
      const stamp=Date.now()
      save('session',JSON.stringify({stamp,h}))
      if(stamp-Number(store.read(key+'notice')||0)>60000){
        save('notice',String(stamp))
        notify('已记录抢兑页登录信息，30分钟内有效，尚未兑换')
      }
      return
    }
    const active=()=>['10','18'].includes(mode)&&now().slice(0,16)===slot.slice(0,16)
    if(!active()||store.read(key+'submitted')===slot)return
    const raw=store.read(key+'session'), session=JSON.parse(raw||'{}')
    if(!session.h?.cookie||!(Date.now()-session.stamp>=0&&Date.now()-session.stamp<=1800000))
      return notify('缺少近期登录信息，本场未提交')
    const post=(path,body)=>new Promise((resolve,reject)=>{
      $httpClient.post({url:'https://act.10010.com/SigninApp/'+path,body,
        headers:{...session.h,'content-type':'application/x-www-form-urlencoded',
        origin:'https://img.client.10010.com',referer:'https://img.client.10010.com/SigininApp/index.html'},
        timeout:5000,'auto-cookie':false,'auto-redirect':false,insecure:false},(err,res,text)=>{
          if(err||Number(res?.status??res?.statusCode)!==200)return reject(Error('http'))
          try{resolve(JSON.parse(text))}catch(e){reject(e)}
        })
    })
    for(let i=0;i<10&&active();i++){
      if(i)await wait(3000)
      if(!active())break
      const result=await post('new_convert/prizeList','')
      const tabs=result.data?.datails?.tabItems
      if(result.status!=='0000'||!Array.isArray(tabs))return notify('列表查询异常，请检查登录状态，未提交')
      const tab=tabs.find(x=>x.time===slot)
      if(tab?.state==='已结束')break
      if(tab?.state!=='抢兑中')continue
      const list=tab.timeLimitQuanListData
      if(!Array.isArray(list))throw Error('list')
      const item=list.find(x=>x.startTime===slot&&x.product_name==='10元话费充值抵扣券'&&
        x.type_name==='话费抵扣券'&&Number(x.market_price)===10&&Number(x.eb_count)===1000&&
        Number(x.eb_count_per)===10&&Number(x.stockSurplus)>0&&/^\d+$/.test(x.product_id)&&x.type_code)
      if(!item)continue
      if(!active()||store.read(key+'submitted')===slot)return
      if(store.read(key+'session')!==raw)return notify('抢兑页登录信息已变化，本场停止')
      // Persist before sending. Never release this marker on failure or timeout.
      save('submitted',slot)
      if(store.read(key+'submitted')!==slot)throw Error('store')
      sent=true
      const reply=await post('convert/prizeConvert','product_id='+encodeURIComponent(item.product_id)+'&typeCode='+encodeURIComponent(item.type_code))
      if(reply.status!=='0000'||!reply.data?.uuid)return notify('提交未确认，不再提交，请查看联通兑换记录')
      for(let j=0;j<3;j++){
        await wait(2000)
        const check=await post('convert/prizeConvertResult','uuid='+encodeURIComponent(reply.data.uuid))
        if(check.status==='0000'&&String(check.data?.userproVo?.product_id)===String(item.product_id))
          return notify('10元券兑换成功，请到联通查看并激活')
        if(check.status!=='0053')return notify('兑换结果待确认，请查看联通兑换记录')
      }
      return notify('本场已提交一次，三次查询均返回兑换失败（0053），不再提交')
    }
    notify('本场查询期间未发现可用的10元券，未提交')
  }catch(e){
    notify(sent?'提交后结果不明，不再提交，请查兑换记录':'读取页面、查询或本地保存失败，未提交')
  }
})().finally(()=>$done({}))
