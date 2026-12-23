// Dock nhạc ẩn/hiện + đánh dấu trang chủ cho CSS boombox/dock.
(function () {
  function ready(fn){ if(document.readyState!=="loading") fn(); else document.addEventListener("DOMContentLoaded",fn); }
  ready(function () {
    var box = document.getElementById("music-box");
    if (!box) return;
    var hideBtn = document.createElement("button");
    hideBtn.type="button"; hideBtn.className="mb-hide"; hideBtn.textContent="×";
    hideBtn.title="Ẩn hộp nhạc (Alt+M)";
    var controls = box.querySelector(".mb-controls");
    if (controls) controls.appendChild(hideBtn);
    var showBtn = document.createElement("button");
    showBtn.type="button"; showBtn.id="music-show"; showBtn.textContent="♪";
    showBtn.title="Hiện hộp nhạc (Alt+M)"; showBtn.style.display="none";
    document.body.appendChild(showBtn);
    function setHidden(h){
      box.classList.toggle("mb-hidden",h);
      showBtn.style.display=h?"block":"none";
      try{localStorage.setItem("studyapp-music-hidden",h?"1":"0");}catch(e){}
    }
    hideBtn.addEventListener("click",function(e){e.stopPropagation();setHidden(true);});
    showBtn.addEventListener("click",function(){setHidden(false);});
    document.addEventListener("keydown",function(e){
      if(e.altKey && (e.key==="m"||e.key==="M")){e.preventDefault();
        setHidden(!box.classList.contains("mb-hidden"));}
    });
    try{ if(localStorage.getItem("studyapp-music-hidden")==="1") setHidden(true); }catch(e){}
    var vinyl=box.querySelector(".mb-vinyl");
    if(vinyl) vinyl.addEventListener("click",function(){ box.classList.toggle("open"); });
    function mark(){ document.body.classList.toggle("sa-home", !!document.querySelector(".cozy-home")); }
    mark();
    new MutationObserver(mark).observe(document.body,{childList:true,subtree:true});
  });
})();
