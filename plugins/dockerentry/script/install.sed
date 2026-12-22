s@const K={card:@import{prepareDocker as ikPrepare}from"/plugins/dockerentry/direct.js?v=33f446d072f8";const K={card:@g
s@n("/advancedService/docker")@n("/docker")@g
s@const t=yield ae(),{is_installed:s,is_running:i}=t\.results||{};@let t;try{t=yield ikPrepare(ae,yield ae())}catch(err){l.error({title:"Docker",content:err.message});return false}if(!t)return false;const{is_installed:s,is_running:i}=t.results||{};@g
s@onSuccess:l=>{if(1===(null==a?void 0:a\.type)){if(0===l\.results\.is_installed)@onSuccess:async l=>{if(1===(null==a?void 0:a.type)){try{l=await ikPrepare(ae,l);if(!l){n?.();return}}catch(err){d.error(err.message);n?.();return}if(0===l.results.is_installed)@g
