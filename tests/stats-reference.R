# called by stats-reference.test.ts with the file of Tessera's results
suppressMessages({library(emmeans);library(car);library(rstatix);library(afex)})
o <- jsonlite::fromJSON(commandArgs(TRUE)[1], simplifyVector = FALSE)
chk <- function(n, got, want, tol=1e-4){ if (is.null(got)) got <- NA; ok <- length(got)==length(want) && all(abs(got-want) <= tol*pmax(1e-3,abs(want))); cat(if (isTRUE(ok)) 'ok  ' else 'DIFF', n, if(!isTRUE(ok)) paste('\n   tessera',paste(signif(got,6),collapse=' '),'\n   R      ',paste(signif(want,6),collapse=' ')), '\n') }
pick <- function(k,f) sapply(o[[k]]$comparisons, function(c) if (is.null(c[[f]])) NA else c[[f]])
A <- c(4.2,5.1,NA,4.8,5.0,4.4,7.9); B <- c(6.1,6.8,5.9,NA,6.5,6.0,9.4); C <- c(5.0,5.6,4.9,6.1,5.2,5.0,NA); D <- c(8.1,7.7,9.9,8.4,NA,NA,NA)
d <- na.omit(data.frame(g=factor(rep(c('A','B','C','D'),each=7)),v=c(A,B,C,D)))
t1 <- t.test(A,B,var.equal=TRUE); chk('unpaired CI',c(pick('unp','ci_low'),pick('unp','ci_high')),t1$conf.int); chk('unpaired p',o$unp$summary$p,t1$p.value)
w <- t.test(A,D); chk('welch',c(o$welch$summary$stat,o$welch$summary$df1,o$welch$summary$p,pick('welch','ci_low')),c(w$statistic,w$parameter,w$p.value,w$conf.int[1]))
p <- t.test(A,B,paired=TRUE); chk('paired with holes',c(o$paired$summary$stat,o$paired$summary$df1,o$paired$summary$p,pick('paired','ci_low'),pick('paired','ci_high')),c(p$statistic,p$parameter,p$p.value,p$conf.int))
f <- aov(v~g,d); s<-summary(f)[[1]]; chk('anova',c(o$tukey$summary$stat,o$tukey$summary$p),c(s[1,4],s[1,5]))
em <- emmeans(f,'g'); for (a in list(c('tukey','tukey'),c('bonf','bonferroni'),c('sidak','sidak'))) { e<-summary(pairs(em,adjust=a[2]),infer=c(TRUE,TRUE)); chk(paste(a[1],'p'),pick(a[1],'p_adj'),e$p.value,1e-3); chk(paste(a[1],'CI'),c(pick(a[1],'ci_low'),pick(a[1],'ci_high')),c(e$lower.CL,e$upper.CL),1e-3) }
e<-summary(pairs(em,adjust='holm')); chk('holm p',pick('holm','p_adj'),e$p.value); chk('raw p',pick('none','p_adj'),summary(pairs(em,adjust='none'))$p.value)
set.seed(1); dn<-summary(contrast(em,'trt.vs.ctrl',ref=1,adjust='mvt'),infer=c(TRUE,TRUE)); chk('dunnett p',pick('dunnett','p_adj'),dn$p.value,.06)
wa<-oneway.test(v~g,d); chk('welch anova',c(o$wa$summary$stat,o$wa$summary$df2,o$wa$summary$p),c(wa$statistic,wa$parameter[2],wa$p.value))
gh<-games_howell_test(d,v~g); chk('games-howell p',pick('wa','p_adj'),gh$p.adj,.02); chk('games-howell CI',-pick('wa','ci_high'),gh$conf.low,.01)
k<-kruskal.test(v~g,d); chk('kruskal',c(o$kw$summary$stat,o$kw$summary$p),c(k$statistic,k$p.value)); du<-dunn_test(d,v~g,p.adjust.method='bonferroni',detailed=TRUE); chk('dunn p',pick('kw','p_adj'),du$p.adj); chk('dunn z',-pick('kw','z'),du$statistic)
cc<-complete.cases(A,B,C); L<-data.frame(id=factor(rep(which(cc),3)),t=factor(rep(c('A','B','C'),each=sum(cc))),v=c(A[cc],B[cc],C[cc])); r<-aov_ez('id','v',L,within='t'); chk('rm anova GG',c(o$rm$summary$stat,o$rm$summary$df1,o$rm$summary$p),c(r$anova_table$F,r$anova_table$`num Df`,r$anova_table$`Pr(>F)`)); fr<-friedman.test(v~t|id,L); chk('friedman',c(o$fr$summary$stat,o$fr$summary$p),c(fr$statistic,fr$p.value))
for (i in 1:4) { v<-list(A,B,C,D)[[i]]; tt<-t.test(v,mu=5); chk(paste('one sample',i),c(o$os$rows[[i]]$stat,o$os$rows[[i]]$p,o$os$rows[[i]]$ci_low),c(tt$statistic,tt$p.value,tt$conf.int[1])) }
m<-list(c(5,6,7),c(8,9,7.5,9.1),c(4,5.5),c(9,8.2,10,7.9),c(6,6.2,5.8,7),c(12,11,13.4)); g<-data.frame(v=unlist(m),r=factor(rep(c(1,1,2,2,3,3),lengths(m))),c=factor(rep(c('wt','ko'),3)[rep(1:6,lengths(m))],levels=c('wt','ko')))
fit<-lm(v~r*c,g,contrasts=list(r=contr.sum,c=contr.sum)); a3<-Anova(fit,type=3); tb<-o$two$anova_table; chk('two-way type III',c(tb[[1]]$F,tb[[2]]$F,tb[[3]]$F),c(a3['r:c','F value'],a3['c','F value'],a3['r','F value']))
q<-summary(emmeans(fit,~c|r)|>pairs(adjust='none'),infer=c(TRUE,TRUE)); chk('two-way raw p',pick('two','p'),q$p.value); chk('two-way sidak',pick('two','p_adj'),1-(1-q$p.value)^3); ee<-summary(pairs(emmeans(fit,~c|r)),by=NULL,adjust='sidak',infer=c(TRUE,TRUE)); chk('two-way CI',pick('two','ci_low'),ee$lower.CL,1e-3)
M<-matrix(c(12,4,5,15),2); fi<-fisher.test(M); chk('fisher p',o$cont$summary$p,fi$p.value); chk('chisq',c(o$chi$summary$stat,o$chi$summary$p),unlist(chisq.test(M,correct=FALSE)[c('statistic','p.value')]))

# repeated measures: comparisons that do not assume sphericity
chk('rm tukey p (emmeans, multivariate)',pick('rm','p_adj'),summary(pairs(emmeans(r,'t',model='multivariate')))$p.value); ci<-summary(pairs(emmeans(r,'t',model='multivariate')),infer=c(TRUE,TRUE)); chk('rm tukey CI',c(pick('rm','ci_low'),pick('rm','ci_high')),c(ci$lower.CL,ci$upper.CL),1e-3)
V<-list(list(c(5,6,7,5.5),c(6.6,8,7.5,9.1)),list(c(4,5.5,6,5.1),c(9,8.2,10,7.9)),list(c(6,6.2,8.8,7),c(7.5,8.9,7.1,9.4)))
for (pp in c(FALSE,TRUE)) { q<-sapply(V,function(x) t.test(x[[1]],x[[2]],paired=pp)$p.value); chk(paste('two-way rm comparisons',pp),pick(if (pp) 'rm2b' else 'rm2','p_adj'),1-(1-q)^3) }
